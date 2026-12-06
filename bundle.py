import re, sys
h = open('index.html', encoding='utf-8').read()
logic = open('logic.js', encoding='utf-8').read()
app = open('app.js', encoding='utf-8').read()
blocks = list(re.finditer(r'<script>\n(.*?)\n</script>', h, re.S))
assert len(blocks) == 2, 'expected 2 inline script blocks, found %d' % len(blocks)
b1, b2 = blocks
assert 'var GM = (function' in b1.group(1), 'first block is not logic.js'
assert 'hidePrices' in b2.group(1), 'second block is not app.js'
new = h[:b1.start(1)] + logic.rstrip('\n') + h[b1.end(1):b2.start(1)] + app.rstrip('\n') + h[b2.end(1):]
open('index.html', 'w', encoding='utf-8').write(new)
print('bundled ok, %d bytes' % len(new.encode('utf-8')))
