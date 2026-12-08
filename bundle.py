import re, sys

# كل الموديولات بتدخل البناء — أي ملف جديد لازم يتضاف هنا، وإلا مش هيوصل للمستخدم.
MODULES = ['logic.js', 'fastpartner.js', 'sync.js', 'inbox.js', 'cheques.js', 'roles.js', 'aging.js', 'stocktake.js',
           'quotes.js', 'backup.js', 'cloudbackup.js', 'audit.js', 'alerts.js', 'perm.js', 'users.js', 'rolefix.js', 'app.js']

h = open('index.html', encoding='utf-8').read()
src = {f: open(f, encoding='utf-8').read() for f in MODULES}

blocks = list(re.finditer(r'<script>\n(.*?)\n</script>', h, re.S))
b1 = next((b for b in blocks if 'var GM = (function' in b.group(1)), None)
b2 = next((b for b in blocks if 'hidePrices' in b.group(1)), None)
assert b1 and b2, 'could not find the logic and app script blocks'
assert b1.start() < b2.start(), 'script blocks are in an unexpected order'

# البلوك الأول: محرك الدفتر | البلوك الثاني: باقي الموديولات + الواجهة
rest = '\n'.join(src[f].rstrip('\n') for f in MODULES[1:])
new = h[:b1.start(1)] + src['logic.js'].rstrip('\n') + h[b1.end(1):b2.start(1)] + rest + h[b2.end(1):]
# بصمة الإصدار: رقم الـcommit بيتكتب في الصفحة عشان أي حد يعرف النسخة اللي شغالة عنده
import subprocess
try:
    _hash = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True).stdout.strip() or 'dev'
except Exception:
    _hash = 'dev'
new = re.sub(r"window\.GM_BUILD='[^']*'", "window.GM_BUILD='%s'" % _hash, new, count=1)
# اللوجو الرسمي: صورة مدمجة (data URI) عشان البرنامج يفضل ملف واحد
import os
if os.path.exists('logo.b64'):
    _logo = open('logo.b64').read().strip()
    new = new.replace('<head>', "<head>\n<script>window.GM_LOGO='data:image/png;base64,%s';</script>" % _logo, 1)
open('index.html', 'w', encoding='utf-8').write(new)

missing = [f for f in MODULES if src[f].rstrip('\n') not in new]
assert not missing, 'module missing from the bundle: %s' % missing
print('bundled ok, %d bytes, %d modules: %s' % (len(new.encode('utf-8')), len(MODULES), ', '.join(MODULES)))
