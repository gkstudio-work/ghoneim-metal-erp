import re, sys

# كل الموديولات بتدخل البناء — أي ملف جديد لازم يتضاف هنا، وإلا مش هيوصل للمستخدم.
MODULES = ['logic.js', 'fastpartner.js', 'sync.js', 'inbox.js', 'cheques.js', 'roles.js', 'aging.js', 'stocktake.js',
           'quotes.js', 'backup.js', 'cloudbackup.js', 'audit.js', 'alerts.js', 'perm.js', 'users.js', 'rolefix.js',
           'team.js', 'team-3d.js', 'team-screen.js', 'plastics.js', 'plastics-screen.js', 'app.js']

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
# بصمة الإصدار — حاجتين منفصلتين عن بعض:
# ١) GM_BUILD: الكوميت اللي البيلد ده قاعد عليه، و«+dirty» لو أي موديول مختلف عن الكوميت.
#    (الملف نفسه بيتكتب قبل الكوميت، فمستحيل يعرف رقم الكوميت اللي هيحويه — علشان كده
#    مابندّعيش إنه نضيف: أي بيلد بيتبني من شجرة فيها تعديلات بيتعلّم +dirty.)
# ٢) GM_BUILD_FP: بصمة محتوى المصادر. دي اللي بتتحقق بيها إن الصفحة الحيّة هي نفس الكود
#    اللي عندك — مقارنة بصمة ببصمة، من غير أي تأخير كوميت.
import subprocess, hashlib
def _git(*args):
    try:
        return subprocess.run(['git'] + list(args), capture_output=True, text=True).stdout.strip()
    except Exception:
        return ''

_head = _git('rev-parse', '--short', 'HEAD')
_dirty = False
for _f in MODULES:
    _committed = _git('show', 'HEAD:' + _f)
    if _committed and _committed.strip() != src[_f].strip():
        _dirty = True
        break
# البصمة = كل الصفحة اللي بتتنشر (CSS + الماركب + كل السكربتات) ما عدا سطر الختم نفسه.
# قبل كده كانت بتحسب الموديولات بس، فأي تعديل CSS خالص كان بيطلع MATCH وهو مش متنزّل.
_STAMP_RE = re.compile(r"window\.GM_BUILD='[^']*';window\.GM_BUILD_FP='[^']*';window\.GM_BUILD_GIT='[^']*';window\.GM_BUILD_AT='[^']*';")
_fp = hashlib.sha256(_STAMP_RE.sub('', new).encode('utf-8')).hexdigest()[:12]
# الختم = البصمة نفسها. الملف ده هو اللي بيتكومت، فمستحيل يحتوي رقم الكوميت بتاعه
# (رقم الكوميت بيتحسب من الشجرة اللي جواه) — والبصمة بتتطابق بالظبط مع الكود اللي شغال،
# ومستحيل تتأخر كوميت، ومستحيل تقول +dirty.
_build = _fp
_gitref = '' if (_dirty or not _head) else _head
_stamp_at = __import__('datetime').datetime.now(__import__('datetime').timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
new = re.sub(r";?window\.GM_BUILD_FP='[^']*'", '', new)
new = re.sub(r";?window\.GM_BUILD_GIT='[^']*'", '', new)
new = re.sub(r";?window\.GM_BUILD_AT='[^']*'", '', new)
new = re.sub(r"window\.GM_BUILD='[^']*'",
             "window.GM_BUILD='%s';window.GM_BUILD_FP='%s';window.GM_BUILD_GIT='%s';window.GM_BUILD_AT='%s'"
             % (_build, _fp, _gitref, _stamp_at), new, count=1)
open('index.html', 'w', encoding='utf-8').write(new)

# ملف النسخة: الصفحة بتقراه بـcache-busting وتعرف منه إن فيه نسخة جديدة
import json as _json
open('version.json', 'w', encoding='utf-8').write(_json.dumps({'fp': _fp, 'built': _stamp_at}, ensure_ascii=False) + '\n')

missing = [f for f in MODULES if src[f].rstrip('\n') not in new]
assert not missing, 'module missing from the bundle: %s' % missing
print('bundled ok, %d bytes, %d modules: %s' % (len(new.encode('utf-8')), len(MODULES), ', '.join(MODULES)))
print('build stamp: %s  (git: %s)  built: %s' % (_build, _gitref or 'تعديلات مش متكومتة', _stamp_at))
