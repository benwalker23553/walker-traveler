#!/usr/bin/env python3
# Sets the app version. Touches ONLY the one line "  const APP_BUILD = 'YYYY-MM-DD HH:MM';" (Dec 7: a loose replace broke the app).
import re, sys, datetime
p = 'index.html'; s = open(p, encoding='utf-8').read()
v = sys.argv[1] if len(sys.argv) > 1 else datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
assert re.fullmatch(r'\d{4}-\d\d-\d\d \d\d:\d\d', v), v
rx = re.compile(r"^(  const APP_BUILD = ')\d{4}-\d\d-\d\d \d\d:\d\d(';)$", re.M)
assert len(rx.findall(s)) == 1, 'expected exactly one APP_BUILD line'
s = rx.sub(lambda m: m.group(1) + v + m.group(2), s); open(p, 'w', encoding='utf-8').write(s); print('APP_BUILD', v)
