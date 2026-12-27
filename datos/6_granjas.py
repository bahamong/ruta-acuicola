"""Lee de los informes de la AUNAP las granjas de cada municipio (2013-2023) y su producción de 2021."""

import re, json, unicodedata, difflib, pickle, pandas as pd, collections

D = pickle.load(open('grafo.pkl', 'rb'))[6]


def nz(s):
    return re.sub(r'[^A-Z]', '', unicodedata.normalize('NFD', s.upper()).encode('ascii', 'ignore').decode())


dep = {nz(x): c for x, c in zip(D.dpto, D.cod_dpto)}
dep['BOLIVAR'] = '13'
M = collections.defaultdict(dict)
for r in D.itertuples():
    M[r.cod_dpto][nz(r.nom_mpio)] = r.cod_mpio
ALIAS = {
    ('05', 'CARMENDEVIBORAL'): '05148',
    ('05', 'SANTAFEDEANTIOQUIA'): '05042',
    ('13', 'CARTAGENADEINDIAS'): '13001',
    ('76', 'CALI'): '76001',
    ('41', 'PITALITO'): '41551',
}


def cod(d, n):
    k = nz(n)
    m = M[d]
    if k in m:
        return m[k]
    if (d, k) in ALIAS:
        return ALIAS[d, k]
    q = [x for x in m if x.startswith(k) or k.startswith(x)]
    if len(q) == 1 and len(k) > 4:
        return m[q[0]]
    g = difflib.get_close_matches(k, m, 1, 0.8)
    return m[g[0]] if g else None


num = re.compile(r'^(-|[\d.]+(,\d+)?)$')


def filas(txt, k):
    T = [x.strip() for x in txt if x.strip()]
    out = []
    nom = []
    vals = []
    for t in T:
        if re.match(r'^<<\d+>>$', t):
            skip = True
            continue
        for w in [t] if not num.match(t.split(' ')[0]) or num.match(t) else t.split(' '):
            if num.match(w):
                vals.append(w)
            else:
                if vals:
                    out.append((nom, vals))
                    nom = []
                    vals = []
                nom.append(w)
    out.append((nom, vals))
    return out


f = lambda x: 0.0 if x == '-' else float(x.replace('.', '').replace(',', '.'))
RUIDO = (
    'departamento',
    'municipio',
    'año',
    'total',
    'categoría',
    'grandes',
    'anexo',
    'marco',
    'y por',
    'estimada',
    'i.c.',
    'lim.',
    'producción',
    'aguas del',
    'establecida',
    'evaluados',
    'piloto',
)


def lee(txt, k, estr=False):
    d = None
    R = {}
    mal = []
    for nom, v in filas(txt, k):
        nom = [n for n in nom if not n.lower().startswith(RUIDO) or n.lower() == 'x']
        # un numero suelto de pagina puede ir delante o detras
        n = [x for x in nom if x.lower() not in ('aguas cálidas', 'aguas frías', 'aguas cálidas y frías')]
        tot = any('total' in x.lower() for x in nom)
        for i in (2, 1):
            if len(n) >= i and nz(''.join(n[:i])) in dep and (len(n) > i or nz(''.join(n[:i])) not in M.get(d, {})):
                d = dep[nz(''.join(n[:i]))]
                n = n[i:]
                break
        if tot or not n or not v or d is None:
            continue
        c = None
        for a in range(len(n)):
            c = cod(d, ' '.join(n[a:]))
            if c:
                break
        if c is None or len(v) < k:
            mal.append((d, n, v))
            continue
        R[c] = [f(x) for x in v[:k]]
    return R, mal


L = lambda p: [l for l in open(p) if l.strip()]
a = L('inv.txt')
i = [j for j, l in enumerate(a) if l.startswith('Anexo 7')][-1]
U, mal = lee(a[i + 3 :], 5)
print('UPA', len(U), sum(v[4] for v in U.values()))
print(mal[:40])
c = L('chT.txt')
x = [[j for j, l in enumerate(c) if l.startswith(f'Anexo {q}')][-1] for q in (6, 7, 8)]
P6, m6 = lee(c[x[0] + 3 : x[1]], 4)
P7, m7 = lee(c[x[1] + 2 : x[2]], 3)
print(len(P6), sum(v[3] for v in P6.values()), m6)
print(len(P7), sum(v[0] for v in P7.values()), m7)
P = {k: P6.get(k, [0] * 4)[3] + P7.get(k, [0])[0] for k in set(P6) | set(P7)}
for q in ('23', '41', '73'):
    print(q, sum(v for k, v in P.items() if k[:2] == q))
json.dump({'upa': {k: v[4] for k, v in U.items()}, 't2021': P}, open('granjas.json', 'w'))
