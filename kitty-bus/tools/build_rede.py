#!/usr/bin/env python3
"""Converte o GTFS oficial (zip) no data/rede.json do Kitty Bus.

Uso: GTFS_URL=<link do zip> python3 tools/build_rede.py   (ou: python3 tools/build_rede.py arquivo.zip)
O link não fica no código: vem da variável de ambiente (no GitHub, de um segredo).

Saída (compacta):
  lines    [[id, numero, nome]]
  stops    [[id, nome, lat, lng, endereco]]
  trajetos [{id, l, s, headsign, p:[paradas], d:[metros], len, poly,
             pf:[[segundos desde a 1ª parada, por parada]],  # perfis de tempo distintos
             h:{u|s|d: [[saida_seg, perfil], ...]}}]           # cada viagem com o seu perfil
"""
import csv, io, json, math, os, sys, urllib.request, zipfile, collections, datetime

src = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('GTFS_URL')
if not src: sys.exit('informe o zip ou GTFS_URL')
data = open(src, 'rb').read() if os.path.exists(src) else urllib.request.urlopen(src, timeout=120).read()
z = zipfile.ZipFile(io.BytesIO(data))
def rows(name):
    with z.open(name) as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding='utf-8-sig'))

def sec(t): h, m, s = map(int, t.split(':')); return h * 3600 + m * 60 + s
def hav(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    x = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(x))
def enc(coords):  # polilinha do Google (lat,lng 1e5)
    out, plat, plng = [], 0, 0
    for lat, lng in coords:
        for v, p in ((round(lat * 1e5), plat), (round(lng * 1e5), plng)):
            d = v - p; d = ~(d << 1) if d < 0 else d << 1
            while d >= 0x20: out.append(chr((0x20 | (d & 0x1f)) + 63)); d >>= 5
            out.append(chr(d + 63))
        plat, plng = round(lat * 1e5), round(lng * 1e5)
    return ''.join(out)

routes = {r['route_id']: r for r in rows('routes.txt')}
cal = {}
for c in rows('calendar.txt'):
    cal[c['service_id']] = [k for k, days in (('u', ('monday', 'tuesday', 'wednesday', 'thursday', 'friday')), ('s', ('saturday',)), ('d', ('sunday',))) if any(c[d] == '1' for d in days)]
trips = {t['trip_id']: t for t in rows('trips.txt')}
stops_raw = {s['stop_id']: s for s in rows('stops.txt')}
shapes = collections.defaultdict(list)
for s in rows('shapes.txt'): shapes[s['shape_id']].append((int(s['shape_pt_sequence']), float(s['shape_pt_lat']), float(s['shape_pt_lon'])))
st = collections.defaultdict(list)
for r in rows('stop_times.txt'): st[r['trip_id']].append((int(r['stop_sequence']), r['stop_id'], sec(r['arrival_time'] or r['departure_time'])))

# padrões = (linha, sentido, sequência de paradas)
pats = collections.OrderedDict()
for tid, seq in st.items():
    t = trips.get(tid)
    if not t or t['service_id'] not in cal: continue
    seq.sort()
    key = (t['route_id'], t['direction_id'], tuple(x[1] for x in seq))
    pats.setdefault(key, []).append((t, seq))

used = sorted({sid for k in pats for sid in k[2]})
sidx = {sid: i for i, sid in enumerate(used)}
import re
CODE = re.compile(r'^(PN|PP|P)?\d*$|^PN\d+$', re.I)
def rua(end):  # "Rod. X 1574 - Bairro Cuiabá - MT ..." -> "Rod. X, 1574"
    a = re.split(r' - | Cuiab[aá]\b| V[aá]rzea Grande\b', end or '')[0].strip()
    m = re.match(r'^(.*?)\s+(\d+[A-Za-z]?)$', a)
    return (f'{m.group(1)}, {m.group(2)}' if m else a)[:48] or 'Ponto'
def endereco(e):
    return re.sub(r',?\s*Brasil$', '', re.sub(r'\s+-\s+', ', ', (e or '').strip()))
def nome(s):
    for v in ((s.get('stop_desc') or '').strip(), (s.get('stop_code') or '').strip()):
        if v and not CODE.match(v): return v
    return rua(s.get('stop_name'))
stops = [[sid, nome(stops_raw[sid]), round(float(stops_raw[sid]['stop_lat']), 6), round(float(stops_raw[sid]['stop_lon']), 6), endereco(stops_raw[sid]['stop_name'])] for sid in used]

line_ids = sorted({k[0] for k in pats}, key=lambda r: (routes[r]['route_short_name'].zfill(5), r))
lidx = {r: i for i, r in enumerate(line_ids)}
lines = [[r, routes[r]['route_short_name'], routes[r]['route_long_name']] for r in line_ids]

def project(shape, pt, start):  # metros ao longo da forma até o ponto mais próximo (sempre adiante)
    best, bm = None, 0
    for k in range(start, len(shape) - 1):
        (a, ma), (b, mb) = shape[k], shape[k + 1]
        dx, dy = b[1] - a[1], b[0] - a[0]
        L = dx * dx + dy * dy
        f = 0 if L == 0 else max(0, min(1, ((pt[1] - a[1]) * dx + (pt[0] - a[0]) * dy) / L))
        q = (a[0] + dy * f, a[1] + dx * f)
        dd = hav(pt, q)
        if best is None or dd < best[0] - 1e-6: best = (dd, k); bm = ma + (mb - ma) * f
        if best[0] < 15 and dd > 400: break
    return bm, (best[1] if best else start)

GENERIC = re.compile(r'^\s*(ida|volta|circular|ida e volta|sentido \w+)?\s*$', re.I)
def destino(h, seq):  # "Ida"/"Volta" não dizem nada: usa o nome do ponto final
    return stops[sidx[seq[-1]]][1] if GENERIC.match(h or '') else h
trajetos = []
for (rid, dirid, seq), lst in pats.items():
    t0 = lst[0][0]
    sh = sorted(shapes.get(t0['shape_id'], []))
    coords = [(la, lo) for _, la, lo in sh] or [(float(stops_raw[s]['stop_lat']), float(stops_raw[s]['stop_lon'])) for s in seq]
    cum = [0.0]
    for k in range(1, len(coords)): cum.append(cum[-1] + hav(coords[k - 1], coords[k]))
    shape = list(zip(coords, cum))
    d, k = [], 0
    for sid in seq:
        m, k = project(shape, (float(stops_raw[sid]['stop_lat']), float(stops_raw[sid]['stop_lon'])), k)
        d.append(round(max(m, d[-1] if d else 0)))
    pf, pfi, h = [], {}, {'u': [], 's': [], 'd': []}
    for t, s in lst:
        base = s[0][2]
        prof = tuple(x[2] - base for x in s)
        if prof not in pfi: pfi[prof] = len(pf); pf.append(list(prof))
        for dt in cal[t['service_id']]: h[dt].append([base, pfi[prof]])
    for v in h.values(): v.sort()
    trajetos.append({
        'id': f"{rid}_{dirid}_{len(trajetos)}", 'l': lidx[rid], 's': 'ida' if dirid == '0' else 'volta',
        'headsign': destino(t0['trip_headsign'], seq), 'p': [sidx[s] for s in seq], 'd': d, 'len': round(cum[-1]),
        'poly': enc(coords), 'pf': pf, 'h': {k2: v for k2, v in h.items() if v}
    })

fi = next(rows('feed_info.txt'), {}) if 'feed_info.txt' in z.namelist() else {}
out = {'v': 2, 'fonte': 'GTFS oficial MTU', 'builtAt': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
       'validade': [fi.get('feed_start_date'), fi.get('feed_end_date')], 'lines': lines, 'stops': stops, 'trajetos': trajetos}
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'rede.json')
os.makedirs(os.path.dirname(dst), exist_ok=True)
json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f"linhas {len(lines)} · paradas {len(stops)} · trajetos {len(trajetos)} · viagens {sum(len(x) for x in pats.values())} · {os.path.getsize(dst)//1024} KB")
