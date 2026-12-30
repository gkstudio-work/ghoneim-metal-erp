/* مفيش فتح شركة من نفسنا: الاختيار بمعرّف موجود، وغير كده شاشة «اختار الشركة». */
var fs = require('fs'), path = require('path');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name); } }

ok('the active company is never picked by position', html.indexOf('if (!coFind(id)) id = (a[0] || {}).id') < 0);
ok('an unknown saved id means no company is open', /function coActive\(\)[\s\S]{0,400}return '';/.test(html));
ok('a picker screen exists', html.indexOf('function coPickShow') >= 0);
ok('the picker asks in Arabic', html.indexOf('اختار الشركة') >= 0);
ok('the picker only opens companies that exist', html.indexOf('if (!coFind(id)) return;') >= 0);
ok('boot stops at the picker', /if \(coGate\(\)\) \{ try \{ coPickShow\(\); \}/.test(html));


ok('the migration path does not auto-open the first company', /var a = coList\(\);\n\s*\/\* فيه قائمة شركات: مفيش فتح تلقائي/.test(html));

console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
