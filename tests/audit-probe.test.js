/* اختبار انحدار للمدقق: ١٥ حالة حقيقية بشكل بيانات الشاشات، ولازم كلها تعدّي.
   أي «فرق كاذب» = المدقق بيبلّغ عن فرق مش موجود، وده أخطر من إنه مايلاقيش فرق حقيقي. */
const { execFileSync } = require('child_process');
const path = require('path');
const root = path.join(__dirname, '..');

let out = '';
let failed = false;
try {
  out = execFileSync('node', [path.join(root, 'audit-probe.js'), path.join(root, 'logic.js'), path.join(root, 'audit.js')], { encoding: 'utf8' });
} catch (e) {
  failed = true;
  out = String((e && e.stdout) || '') + String((e && e.stderr) || '');
}

const m = out.match(/حالات فيها بلاغات:\s*(\d+)\s*من\s*(\d+)/);
const bad = m ? Number(m[1]) : -1;
const total = m ? Number(m[2]) : -1;

console.log(out.split('\n').filter(l => /^(سليم|فرق كاذب|خطأ)/.test(l)).join('\n'));
console.log('---');
if (failed || !m) { console.log('✗ السكربت ماشتغلش'); console.log(out.slice(-800)); process.exit(1); }
if (bad !== 0 || total !== 15) {
  console.log('✗ ' + bad + ' من ' + total + ' حالة فيها بلاغ — لازم صفر');
  process.exit(1);
}
console.log('✓ 15/15 حالة نضيفة — مفيش فرق كاذب');
