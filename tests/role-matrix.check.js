/* role-matrix.check.js — ريجريشن بالأدوار على الشاشات المهمة
   الاستخدام: node tests/role-matrix.check.js <index.html> [module dir]
   بيغطي: «حسابي الشخصي» للمالك بس · المخزن مابيشوفش أسعار · القراءة فقط مفيش زراير إنشاء
          · «الخطوة اللي بعدها» مابتوّديش شاشة مش من صلاحية الدور · المالك شايف كل الشاشات */
const { spawn } = require('child_process');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = 'file://' + (process.argv[2] || '/tmp/index.html');
let pass = 0, fail = 0;
function ck(n, ok, d) { ok ? pass++ : fail++; console.log((ok ? '✓' : '✗') + ' ' + n + (d ? ' — ' + d : '')); }
const ROUTES = ['#/', '#/items', '#/collect', '#/moves', '#/sales', '#/purchases', '#/settings', '#/ownerAcc'];
const ROLES = [
  { id: 'u1', label: 'مالك', user: `{id:'u1',name:'المالك',pin:'',owner:true,co:{}}` },
  { id: 'u2', label: 'محاسب', user: `{id:'u2',name:'محاسب',pin:'',owner:false,co:{co1:'accountant'}}` },
  { id: 'u3', label: 'مخزن', user: `{id:'u3',name:'مخزن',pin:'',owner:false,co:{co1:'store'}}` },
  { id: 'u4', label: 'موظف', user: `{id:'u4',name:'موظف',pin:'',owner:false,co:{co1:'employee'}}` },
  { id: 'u5', label: 'قراءة', user: `{id:'u5',name:'قراءة',pin:'',owner:false,co:{co1:'viewer'}}` }
];
(async () => {
  const port = 9971;
  const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=/tmp/cdp-roles-${Date.now()}`, 'about:blank'], { stdio: 'ignore' });
  let t = null;
  for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/json/list`); t = await r.json(); if (t && t.length) break; } catch (e) { } await sleep(200); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl);
  let id = 0; const pend = new Map();
  const send = (m, p) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error('cdp')) : p.res(m.result); } });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 1000, deviceScaleFactor: 1, mobile: false });
  const ev = async x => {
    const r = await send('Runtime.evaluate', { expression: `(function(){try{return String((function(){ ${x} })())}catch(e){return 'ERR:'+e.message}})()`, returnByValue: true, awaitPromise: true });
    return r.result ? r.result.value : 'NOVAL';
  };
  const reload = async () => { await send('Page.reload', { ignoreCache: false }); await sleep(3200); };
  await send('Page.navigate', { url: URL }); await sleep(3400);
  ck('٠) نسخة البناء موجودة', /^[0-9a-f]{7,40}$/.test(await ev(`return String(window.GM_BUILD)`)), await ev(`return String(window.GM_BUILD)`));
  await ev(`localStorage.setItem('gm_users',JSON.stringify([${ROLES.map(r => r.user).join(',')}]));try{localStorage.removeItem('gm_session')}catch(e){};return 1`);
  await reload();
  const key = await ev(`var k='';for(var i=0;i<localStorage.length;i++){var kk=localStorage.key(i);var o=null;try{o=JSON.parse(localStorage.getItem(kk)||'null')}catch(e){} if(o&&o.v&&o.whs){k=kk;break}} return k`);
  await ev(`var b=JSON.parse(localStorage.getItem('${key}'));
    b.whs=[{id:'w1',name:'المخزن الرئيسي'}];
    b.items=[{id:'i1',name:'حديد',unit:'كجم',price:10,buy:8,cost:8,cat:'product',catName:'منتجات',min:0}];
    b.partners=[{id:'p1',name:'شركة النور',kind:'customer'},{id:'p2',name:'مورد الحديد',kind:'supplier'}];
    b.accounts=[{id:'a1',name:'الخزنة',kind:'cash'}];
    b.docs=[{id:'d1',kind:'receipt',no:'RC-1',date:'2026-11-03',partnerId:'p1',status:'posted',lines:[{qty:1,price:1000}],pay:[{accountId:'a1',amount:1000}]}];
    b.audit=[];b.moves=[{id:'m0',itemId:'i1',whId:'w1',qty:100,cost:8,kind:'opening',date:'2026-12-01'}];
    b.meta=b.meta||{};b.meta.dataV=1;delete b.ownerAcc;localStorage.setItem('${key}',JSON.stringify(b));return 1`);
  const login = async (u) => {
    await ev(`try{localStorage.removeItem('gm_session')}catch(e){}`); await reload();
    await ev(`var s=document.getElementById('lgUser');if(s){s.value='${u}';s.dispatchEvent(new Event('change',{bubbles:true}))}
      var p=document.getElementById('lgPin');if(p){p.value='';p.dispatchEvent(new Event('input',{bubbles:true}))}
      var b=document.getElementById('lgOk');if(b)b.click();return 1`);
    await sleep(1700);
  };
  const viewTxt = `var v=document.getElementById('view');return v?v.innerText.replace(/\\s+/g,' '):''`;
  const res = {};
  for (const r of ROLES) {
    await login(r.id);
    const o = { blocked: [], dead: [], create: 0, money: 0 };
    for (const h of ROUTES) {
      await ev(`location.hash='${h}'`); await sleep(780);
      const vt = await ev(viewTxt);
      if (/مش ضمن صلاحيتك/.test(String(vt))) { o.blocked.push(h); continue; }
      const g = await ev(`var gd=document.querySelector('.gd-next');if(!gd)return '{}';var b=gd.querySelector('button[data-go]');return JSON.stringify({go:b?b.getAttribute('data-go'):''})`);
      let go = ''; try { go = JSON.parse(g).go || ''; } catch (e) { }
      if (go) {
        await ev(`var b=document.querySelector('.gd-next button[data-go]');if(b)b.click();return 1`); await sleep(780);
        if (/مش ضمن صلاحيتك/.test(String(await ev(viewTxt)))) o.dead.push(h + ' → ' + go);
      }
      const cb = await ev(`var n=0;document.querySelectorAll('#view [data-act],#view .page-head button').forEach(function(b){var a=b.getAttribute('data-act')||'';if(/^new|^add|^wipe|^expense$|^income$|^receipt$|^payment$|^acctransfer$|^grn$|^transfer$|^damage$/.test(a))n++});return String(n)`);
      o.create = Math.max(o.create, Number(cb) || 0);
      if (['#/items', '#/moves', '#/sales', '#/purchases'].indexOf(h) >= 0) {
        const pr = await ev(`var v=document.getElementById('view');var t=v?v.innerText:'';var m=t.match(/\\d[\\d,]*\\.?\\d*\\s*ج\\.م/g)||[];return String(m.length)`);
        o.money = Math.max(o.money, Number(pr) || 0);
      }
    }
    res[r.label] = o;
    console.log(`— ${r.label}: محجوب=${JSON.stringify(o.blocked)} · خطوات ميتة=${JSON.stringify(o.dead)} · أزرار إنشاء=${o.create} · أرقام فلوس=${o.money}`);
  }
  ck('١) «حسابي الشخصي» للمالك بس', !res['مالك'].blocked.includes('#/ownerAcc') && ['محاسب', 'مخزن', 'موظف', 'قراءة'].every(l => res[l].blocked.includes('#/ownerAcc')));
  ck('٢) المخزن مابيشوفش أسعار', res['مخزن'].money === 0, 'أرقام ظاهرة: ' + res['مخزن'].money);
  ck('٣) القراءة فقط مفيش عنده زراير إنشاء', res['قراءة'].create === 0, 'أزرار: ' + res['قراءة'].create);
  const dead = [].concat(...Object.keys(res).map(k => res[k].dead));
  ck('٤) «الخطوة اللي بعدها» مابتوّديش شاشة مش من صلاحية الدور', dead.length === 0, JSON.stringify(dead));
  ck('٥) المالك شايف كل الشاشات', res['مالك'].blocked.length === 0, JSON.stringify(res['مالك'].blocked));
  console.log('\nناجح: ' + pass + ' — فاشل: ' + fail + ' — الإجمالي: ' + (pass + fail));
  try { ws.close(); } catch (e) { }
  chrome.kill();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.message)); process.exit(1); });
