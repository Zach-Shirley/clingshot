# Sets each level's par from its solver result (tests/routes): launches = solver best + 1, or the
# forgiving (human) route from scripts/robust.ts if that is longer,
# time = solver flight time + 2.4 s of aiming per par launch + 3 s, rounded up.
import re, json, os, math
src = open('src/levels.ts', encoding='utf8').read()
i = 0
forgiving = json.load(open('tests/routes/forgiving.json')) if os.path.exists('tests/routes/forgiving.json') else {}
def f(m):
    global i; i += 1
    p = f'tests/routes/L{i:02d}.json'
    if not os.path.exists(p): return m.group(0)
    r = json.load(open(p))
    best = r['minWin'] or len(r['path'])
    winT = r.get('winTime') or ((r['suggest'][1] - r['minWin'] * 1.6 - 2) if r['minWin'] else best * 1.2)
    j = r['minWin'] + 1 if r['minWin'] else best
    if forgiving.get(str(i)): j = max(j, forgiving[str(i)])
    t = math.ceil(winT + 2.4 * j + 3)
    print(i, r['name'], f'par {j} launches / {t}s')
    return f'par: [{j}, {t}]'
open('src/levels.ts', 'w', encoding='utf8').write(re.sub(r'par: \[(\d+), (\d+)\]', f, src))
