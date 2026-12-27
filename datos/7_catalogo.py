"""Reúne todo en los archivos que descarga la aplicación. Los deja en la carpeta sal/."""

import pandas as pd, numpy as np, json, pickle, re, unicodedata, gzip, collections

HH, KK, modo, D = pickle.load(open('matriz.pkl', 'rb'))
I0, J0, KMe, MIe, GEO = pickle.load(open('grafo2.pkl', 'rb'))
IX = {c: i for i, c in enumerate(D.cod_mpio)}
N = len(D)


def sinac(s):
    return unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode()


def nz(s):
    return re.sub(r'[^A-Z0-9 ]', '', sinac(s.upper())).strip()


MEN = {'de', 'del', 'la', 'las', 'los', 'y', 'el', 'en', 'al'}


def tit(s):
    w = re.sub(r'\s+', ' ', s.strip()).lower().split(' ')
    r = []
    for i, x in enumerate(w):
        if i and x in MEN and not (x in ('el', 'la', 'los', 'las') and w[i - 1] == '-'):
            r.append(x)
        elif x in ('d.c.', 'd.c'):
            r.append('D.C.')
        else:
            r.append(re.sub(r'(^|[(\-\'])([^\W\d_])', lambda m: m[1] + m[2].upper(), x))
    return ' '.join(r)


nom = [tit(x) for x in D.nom_mpio]
ren = {'11001': 'Bogotá', '76001': 'Cali', '54001': 'Cúcuta', '13001': 'Cartagena', '05042': 'Santa Fe de Antioquia'}
for c, v in ren.items():
    nom[IX[c]] = v
dcod = sorted(set(D.cod_dpto))
dn = {r.cod_dpto: tit(r.dpto) for r in D.itertuples()}
dn['88'] = 'San Andrés y Providencia'
dn['11'] = 'Bogotá'
pob = pd.read_pickle('pob26.pkl')
P = np.array([pob.Total.get(c, 0) for c in D.cod_mpio])
RU = np.array([pob['Centros Poblados y Rural Disperso'].get(c, 0) for c in D.cod_mpio])
print('pob fuera de divipola', [(x, pob.Total[x]) for x in pob.index if x not in IX])
# --- producción departamental 2023 (MADR), t vivas
prod = dict(
    zip(
        '91 05 81 08 13 15 17 18 85 19 20 27 23 25 95 44 41 47 50 52 54 86 63 68 66 70 73 76 97 99'.split(),
        [
            107,
            7582,
            2111,
            2161,
            3565,
            4844,
            4654,
            3919,
            6360,
            3070,
            3404,
            2304,
            10372,
            5367,
            113,
            2152,
            73985,
            1519,
            23098,
            3320,
            1120,
            1615,
            224,
            2583,
            2050,
            3779,
            17276,
            5032,
            145,
            5,
        ],
    )
)
assert abs(sum(prod.values()) - 197835) <= 1  # la fuente redondea
nac = dict(prod)
nac['41'] -= 15464
tr = ['05', '15', '25', '66', '19', '41']
tt = sum(prod[x] for x in tr if x != '41') + 3000
for x in tr:
    nac[x] -= 1771 * (3000 if x == '41' else prod[x]) / tt
g = json.load(open('granjas.json'))
upa = g['upa']
cen = g['t2021']
ab = pd.read_pickle('ab.pkl')
CU = ['Tilapia', 'Cachama', 'Trucha', 'Mojarra']
o = ab[ab.p.isin(CU)].groupby('mu').kg.sum() / 1000
NOORI = {'08001', '13001', '05001', '11001', '76001', '68001', '66001', '05360', '54001'}
of = np.zeros(N)
cal = np.zeros(N, int)  # 1 censo municipal 2021, 2 reparto por granjas, 3 reparto por despachos y población rural
for d, t in nac.items():
    m = [i for i in range(N) if D.cod_dpto[i] == d]
    c = [D.cod_mpio[i] for i in m]
    if d in ('23', '41', '73'):
        w = np.array([cen.get(x, 0) for x in c])
        q = 1
    else:
        s = np.array([o.get(x, 0) if x not in NOORI else 0 for x in c])
        u = np.array([upa.get(x, 0) for x in c], float)
        q = 2
        if s.sum() > 0.8 * t:
            s *= 0.8 * t / s.sum()
        if u.sum() == 0:
            u = np.where(P[m] > 0, RU[m], 0).astype(float)
            u[u < np.sort(u)[-min(12, len(u))]] = 0
            q = 3
        w = s + (t - s.sum()) * u / u.sum()
    of[m] = w / w.sum() * t
    cal[m] = np.where(w > 0, q, 0)
of = of / 365 * 1000  # kg/día
of[of < 1] = 0
cal[of == 0] = 0
print('oferta t/día', of.sum() / 1e3, 'estaciones', (of > 0).sum(), collections.Counter(cal))
PC = (197835 - 15464 - 1771) / 52117067 * 1000
print('kg vivos/hab', PC)
# --- precios
pr = pd.read_csv('pescados.csv')
pr = pr[
    pr.p.isin(
        ['Tilapia roja entera fresca', 'Cachama de cultivo fresca', 'Mojarra lora entera fresca', 'Trucha entera fresca', 'Trucha en corte mariposa']
    )
]
na = pr.groupby('p').precio.median()
ix = (pr.precio / pr.p.map(na)).groupby(pr.cm.astype(int).astype(str).str.zfill(5)).mean()
canasta = (
    23899 * na['Mojarra lora entera fresca']
    + 4930 * na['Tilapia roja entera fresca']
    + 3084 * na['Cachama de cultivo fresca']
    + 1089 * na['Trucha entera fresca']
) / (23899 + 4930 + 3084 + 1089)
print('canasta', canasta, ix.round(2).to_dict())
rc = [c for c in ix.index if c in IX]
near = np.array(rc)[HH[:, [IX[c] for c in rc]].argmin(1)]
precio = np.array([round(canasta * ix[c] / 10) * 10 for c in near])
# --- acopios
d1 = ab.groupby(['m', 'f']).kg.sum().unstack().fillna(0)
p95 = d1.quantile(0.95, axis=1) / 1000
prom = ab.groupby('m').kg.sum() / 365e3
CO = {
    'Bogotá, D.C., Plaza Las Flores': (4.63354, -74.15591),
    'Bogotá, D.C., Plaza Samper Mendoza': (4.61917, -74.08316),
    'Bogotá, D.C., Paloquemao': (4.61609, -74.08411),
    'Bogotá, D.C., Corabastos': (4.6325, -74.1585),
    'Cali, Cavasa': (3.41159, -76.41431),
    'Bucaramanga, Centroabastos': (7.10289, -73.16559),
    'Barranquilla, Barranquillita': (10.97916, -74.77105),
    'Cartagena, Bazurto': (10.41252, -75.52564),
    'Cúcuta, La Nueva Sexta': (7.92883, -72.49366),
    'Cúcuta, Cenabastos': (7.9263, -72.49358),
    'Medellín, Central Mayorista de Antioquia': (6.18861, -75.58955),
    'Medellín, Plaza Minorista "José María Villa"': (6.25719, -75.57353),
    'Neiva, Surabastos': (2.89347, -75.28043),
    'Pereira, Mercasa': (4.80675, -75.76601),
    'Armenia, Mercar': (4.528, -75.71249),
}
MU = {
    'Bogotá': '11001',
    'Cali': '76001',
    'Bucaramanga': '68001',
    'Barranquilla': '08001',
    'Cartagena': '13001',
    'Cúcuta': '54001',
    'Medellín': '05001',
    'Neiva': '41001',
    'Pereira': '66001',
    'Armenia': '63001',
    'Santa Marta (Magdalena)': '47001',
    'Manizales': '17001',
    'Montería': '23001',
    'Pasto': '52001',
    'Popayán': '19001',
    'Sincelejo': '70001',
    'Valledupar': '20001',
    'Villavicencio': '50001',
}
A = []
for m in prom.index:
    if m in ('Pereira, La 41-Impala',):
        continue
    c = MU[m.split(',')[0]]
    i = IX[c]
    y, x = CO.get(m, (D.lat[i], D.lng[i]))
    n = m.split(', ')[-1].replace('"', '')
    n = {
        'Santa Marta (Magdalena)': 'Mercado de Santa Marta',
        'CAV': 'Central de Abastos de Villavicencio',
        'Mercar': 'Mercar Armenia',
        'Mercasa': 'Mercasa Pereira',
        'Mercado del Sur': 'Mercado del Sur de Montería',
        'Nuevo Mercado': 'Nuevo Mercado de Sincelejo',
        'Santa Elena': 'Galería Santa Elena',
        'Bazurto': 'Mercado de Bazurto',
        'El Potrerillo': 'Mercado El Potrerillo',
        'Plaza de mercado del barrio Bolívar': 'Plaza del barrio Bolívar',
    }.get(n, n)
    A.append([n, i, y, x, 'central', p95[m], prom[m]])
for c, n in {
    '15001': 'Complejo de Servicios del Sur',
    '18001': 'Plaza de Florencia',
    '85001': 'Plaza de Yopal',
    '81001': 'Plaza de Arauca',
    '73001': 'Plaza La 21',
    '76520': 'Plaza de Palmira',
    '76834': 'Plaza de Tuluá',
    '27001': 'Plaza de Quibdó',
    '44001': 'Mercado de Riohacha',
    '86001': 'Plaza de Mocoa',
    '95001': 'Plaza de San José del Guaviare',
    '99001': 'Plaza de Puerto Carreño',
    '94001': 'Plaza de Inírida',
    '97001': 'Plaza de Mitú',
    '91001': 'Mercado de Leticia',
    '88001': 'Mercado de San Andrés',
}.items():
    i = IX[c]
    A.append([n, i, D.lat[i], D.lng[i], 'plaza', 0, 0])
PL = '41524 41132 41615 41396 41298 25183 05360 15759 66682 05400 11001'.split()  # Hobo es 41349
PL = [c if c != '41396' else '41349' for c in PL]
for c in PL:
    i = IX[c]
    print(nom[i], end=' ')
    A.append([f'Planta certificada de {nom[i]}', i, D.lat[i], D.lng[i], 'planta', 0, 0])
print()
dem = P * PC / 365  # kg vivos/día
dd = collections.defaultdict(float)
for i in range(N):
    dd[D.cod_dpto[i]] += dem[i] / 1000
dd['11'] += dd['25']
sd = collections.defaultdict(float)
for i in range(N):
    sd[D.cod_dpto[i]] += of[i] / 1000
for a in A:
    d = D.cod_dpto[a[1]]
    G = [b for b in A if D.cod_dpto[b[1]] == d]
    if a[4] == 'planta':
        a.append(max(5, min(40, sd[d] / sum(b[4] == 'planta' for b in G))) if d != '11' else 10)
    else:
        H = [b for b in G if b[4] != 'planta']
        fal = max(0, 1.25 * dd[d] - sum(b[5] for b in H))
        a.append(max(a[5] + fal * (a[5] + 1) / sum(b[5] + 1 for b in H), 1.25 * dem[a[1]] / 1000 if a[4] == 'plaza' else 0.5))
print('capacidad', sum(a[7] for a in A))
[print(a[0], '|', nom[a[1]], a[4], round(a[5], 1), round(a[6], 1), round(a[7], 1)) for a in A]
rec = [0] * N
for i, m in modo.items():
    if m:
        rec[i] = {'rio': 200 + 8 * m[1], 'aire': 3500, 'mar': 2000}[m[0]]
acc = [{'rio': 1, 'mar': 2, 'aire': 3}[modo[i][0]] if modo[i] else 0 for i in range(N)]
# --- tiendas reales
T = pd.read_pickle('lug.pkl')
T = T[T.nombre.notna()]
n = T.nombre.map(nz)
cad = r'\b(D1|ARA|EXITO|OLIMPICA|JUMBO|METRO|CARULLA|SURTIMAX|MAKRO|PRICESMART|ALKOSTO|MERCACENTRO|SUPERINTER|SUPER INTER|EURO|ZAPATOCA|CONSUMO|SURTIMAYORISTA|MERCALDAS|COLSUBSIDIO|MEGATIENDAS|ISIMO|COMFANDI|SUPERTIENDAS|CANAVERAL|SURTIFAMILIAR|MERCAMIO|MERCAR|PANORAMA|MAS POR MENOS|MERCADEFAM|CAFAM|D MIL)\b'
ge = r'SUPERMERCAD|SUPER MERCAD|HIPERMERCAD|AUTOSERVICIO|\bMERCA|MERCADOS|MINIMERCAD|MINIMARKET|SURTI|SUPERTIENDA|SUPERETE|CIGARRERIA'
pe = r'PESCADER|PISCICOL|\bPEZ\b|\bPECES\b|TRUCHER'
no = r'ELECTRIC|JUSTO.*BUENO|CARREFOUR|NATURIST|MASCOT|PINTU|PAPEL|REPUEST|LLANTA|FERRET|DROGU|FARMA|ROPA|CALZADO|LICOR|HELAD|PASTEL|RESTAURANT|PARQUEADERO|CAJERO|ACUARIO|ALMACENES LA 14|OUTLET|AGROPEC|OPTICA|MOTOS|MERCADEO|MARKETING|GASOLIN|ESTACION|BANCO|VIAJES|SURTIDORA DE|SURTITELAS|SURTIPIEL|MERCADERIA|CEVICH|PESCA DEPORT'
g1 = T.cat.isin(['grocery_store', 'superstore', 'discount_store', 'warehouse_club_store', 'organic_grocery_store', 'wholesale_grocer']) & (
    T.conf >= 0.5
)
fi = T.cat.isin(['fishmonger', 'seafood_market', 'fish_farm', 'meat_wholesaler']) & (T.conf >= 0.4)
su = n.str.contains(r'SUPERMERCAD|SUPER MERCAD|HIPERMERCAD|AUTOSERVICIO|MINIMERCAD', regex=True) & (T.conf >= 0.4)
ca = T.cat.isin(
    [
        'grocery_store',
        'superstore',
        'discount_store',
        'warehouse_club_store',
        'food_and_beverage_store',
        'shopping',
        'convenience_store',
        'department_store',
        'retail',
    ]
) & (T.conf >= 0.3)
ti = np.where(
    (fi | g1) & n.str.contains(pe, regex=True),
    3,
    np.where(ca & n.str.contains(cad, regex=True), 1, np.where(su | (g1 & n.str.contains(ge, regex=True)), 2, 0)),
)
T = T.assign(ti=ti)[(ti > 0) & ~n.str.contains(no, regex=True) & T.est.isin([None, 'open'])]
print('tiendas', len(T), T.ti.value_counts().to_dict())
from scipy.spatial import cKDTree

K = cKDTree(D[['lng', 'lat']].values)
dist, j = K.query(T[['lng', 'lat']].values, k=12)
nn = [nz(x) for x in nom]
res = []
for l, a, b in zip(T['loc'].map(lambda x: nz(x if isinstance(x, str) else '')), dist, j):
    m = [q for p, q in zip(a, b) if p < 0.45 and l and (nn[q] == l or l.startswith(nn[q] + ' '))]
    res.append(m[0] if m else b[0])
T['mun'] = res
T = T.sort_values(['ti', 'conf'], ascending=[True, False])
out = collections.defaultdict(list)
visto = collections.defaultdict(list)
for r in T.itertuples():
    k = re.sub(r'\s+', ' ', r.nombre).strip()[:42]
    if any(abs(r.lat - y) + abs(r.lng - x) < 0.0004 for y, x in visto[r.mun]):
        continue
    if len(out[r.mun]) >= 120:
        continue
    visto[r.mun].append((r.lat, r.lng))
    out[r.mun].append([k, round((r.lat - D.lat[r.mun]) * 1e4), round((r.lng - D.lng[r.mun]) * 1e4), r.ti])
print('tiendas finales', sum(map(len, out.values())), 'municipios con tiendas', len(out))
print(T.nombre.sample(40, random_state=4).tolist())


# --- salida
def delta(v):
    v = np.round(v).astype(int)
    return [int(v[0])] + [int(x) for x in np.diff(v)]


R = lambda v, d=0: [int(x) if d == 0 else round(float(x), d) for x in v]
di = {c: i for i, c in enumerate(dcod)}
cat = {
    'fecha': '2026-12',
    'kgPorPersona': round(PC, 3),
    'preciosNacional': round(canasta),
    'departamentos': [[c, dn[c]] for c in dcod],
    'mun': {
        'codigo': list(D.cod_mpio),
        'nombre': nom,
        'depto': [di[c] for c in D.cod_dpto],
        'lat': delta(D.lat * 1e4),
        'lng': delta(D.lng * 1e4),
        'poblacion': R(P),
        'oferta': R(of),
        'calidad': R(cal),
        'granjas': [int(upa.get(c, 0)) for c in D.cod_mpio],
        'precio': R(precio / 10),
        'acceso': acc,
        'recargo': [int(round(x / 10) * 10) for x in rec],
        'tiendas': [len(out.get(i, [])) for i in range(N)],
    },
    'acopios': [
        {
            'nombre': a[0],
            'mun': int(a[1]),
            'lat': round(float(a[2]), 4),
            'lng': round(float(a[3]), 4),
            'clase': a[4],
            'observado': round(float(a[6]), 2),
            'pico': round(float(a[5]), 1),
            'capacidad': round(float(a[7]), 1),
        }
        for a in A
    ],
}
o2 = np.lexsort((J0, I0))
vi = {'de': [], 'a': [], 'km': [], 'min': [], 'forma': []}
pi = 0
LA = np.round(D.lat.values * 200).astype(int)
LO = np.round(D.lng.values * 200).astype(int)
for e in o2:
    vi['de'].append(int(I0[e] - pi))
    pi = I0[e]
    vi['a'].append(int(J0[e] - I0[e]))
    vi['km'].append(int(round(KMe[e])) or 1)
    vi['min'].append(int(MIe[e]))
    y, x = LA[I0[e]], LO[I0[e]]
    s = []
    for px, py in GEO[e]:
        a, b = round(py * 200), round(px * 200)
        if (a, b) != (y, x):
            s += [int(a - y), int(b - x)]
            y, x = a, b
    vi['forma'].append(s)
f = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'), default=int)
CP = json.load(open('cp.json'))
cp = collections.defaultdict(list)
for r in CP:
    if r.get('tipo_centro_poblado') == 'CP' and r['codigo_municipio'] in IX and r.get('latitud'):
        i = IX[r['codigo_municipio']]
        cp[i].append(
            [
                tit(r['nombre_centro_poblado']),
                round((float(r['latitud'].replace(',', '.')) - D.lat[i]) * 1e3),
                round((float(r['longitud'].replace(',', '.')) - D.lng[i]) * 1e3),
            ]
        )
print('centros poblados', sum(map(len, cp.values())), len(CP))
import os

os.makedirs('sal', exist_ok=True)
for k, v in {'catalogo': cat, 'vias': vi, 'tiendas': [out.get(i, []) for i in range(N)], 'pueblos': [cp.get(i, []) for i in range(N)]}.items():
    s = f(v)
    open(f'sal/{k}.json', 'w').write(s)
    print(k, len(s) // 1000, 'kB', len(gzip.compress(s.encode())) // 1000, 'gz')
