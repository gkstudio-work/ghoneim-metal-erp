import re, sys
h = open('index.html', encoding='utf-8').read()
logic = open('logic.js', encoding='utf-8').read()
app = open('app.js', encoding='utf-8').read()
sync = open('sync.js', encoding='utf-8').read()
inbox = open('inbox.js', encoding='utf-8').read()
blocks = list(re.finditer(r'<script>\n(.*?)\n</script>', h, re.S))
b1 = next((b for b in blocks if 'var GM = (function' in b.group(1)), None)
b2 = next((b for b in blocks if 'hidePrices' in b.group(1)), None)
assert b1 and b2, 'could not find the logic and app script blocks'
assert b1.start() < b2.start(), 'script blocks are in an unexpected order'
new = h[:b1.start(1)] + logic.rstrip('\n') + h[b1.end(1):b2.start(1)] + sync.rstrip('\n') + '\n' + inbox.rstrip('\n') + '\n' + app.rstrip('\n') + h[b2.end(1):]
open('index.html', 'w', encoding='utf-8').write(new)
print('bundled ok, %d bytes' % len(new.encode('utf-8')))
