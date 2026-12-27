"""Une las vías en una red y ubica en ella las 1.122 cabeceras municipales."""

import pickle, json, numpy as np, pandas as pd, collections
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

E, N = pickle.load(open('vias.pkl', 'rb'))
ids = list(N)
ix = {k: i for i, k in enumerate(ids)}
XY = np.array([N[k] for k in ids])
VEL = {'motorway': 80, 'trunk': 60, 'primary': 50, 'secondary': 40, 'tertiary': 30, 'unclassified': 20}
E = [e for e in E if e[0] in ix and e[1] in ix and e[0] != e[1]]
a = np.array([ix[e[0]] for e in E])
b = np.array([ix[e[1]] for e in E])
d = np.array([e[2] for e in E])
v = np.array([VEL[e[3]] for e in E])
n = len(ids)
h = d / v + 1e-7
# paralelas: conservar la más rápida
o = np.lexsort((h, np.maximum(a, b), np.minimum(a, b)))
a, b, d, h = np.minimum(a, b)[o], np.maximum(a, b)[o], d[o], h[o]
k = np.r_[True, (a[1:] != a[:-1]) | (b[1:] != b[:-1])]
a, b, d, h = a[k], b[k], d[k], h[k]
G = coo_matrix((h, (a, b)), (n, n)).tocsr()
nc, c = connected_components(G, False)
cnt = collections.Counter(c)
big = cnt.most_common(8)
print(nc, big)
D = pd.DataFrame(json.load(open('divipola.json')))
D['lat'] = D.latitud.str.replace(',', '.').astype(float)
D['lng'] = D.longitud.str.replace(',', '.').astype(float)
print(len(D), D.tipo_municipio.value_counts().to_dict())
m = c == big[0][0]
I = np.where(m)[0]
e = np.array([np.cos(np.radians(5)), 1])
T = cKDTree(XY[I] * e)
dist, j = T.query(D[['lng', 'lat']].values * e)
D['nodo'] = I[j]
D['sep'] = dist * 111.2
T2 = cKDTree(XY * e)
d2, _ = T2.query(D[['lng', 'lat']].values * e)
D['sepcual'] = d2 * 111.2
x = D[D.sep > 1.5].sort_values('sep')
print(len(x))
print(x[['cod_mpio', 'nom_mpio', 'dpto', 'sep', 'sepcual']].round(1).to_string())
pickle.dump((a, b, d, h, n, XY, D), open('grafo.pkl', 'wb'))
