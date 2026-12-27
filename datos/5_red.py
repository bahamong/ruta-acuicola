"""Reduce la red vial a los tramos entre municipios que hacen falta, con la forma de cada uno."""

import runpy, numpy as np, pickle, time
from pathlib import Path

g = runpy.run_path(str(Path(__file__).with_name('4_distancias.py')), run_name='mod')
from scipy.sparse.csgraph import dijkstra
from scipy.sparse import coo_matrix
import shapely

HH, KK, modo, D = pickle.load(open('matriz.pkl', 'rb'))
N = len(D)
t0 = time.time()
H = np.maximum((HH + HH.T) / 2, 1e-4).astype('f4')
np.fill_diagonal(H, 0)
EPS = 0.025
need = np.zeros((N, N), bool)
for i in range(N):
    M = H[i][:, None] + H
    M[i] = np.inf
    np.fill_diagonal(M, np.inf)
    need[i] = M.min(0) > H[i] * (1 + EPS)
need |= need.T
I, J = np.where(np.triu(need, 1))
print('aristas', len(I), time.time() - t0)
K = (KK + KK.T) / 2
q = lambda x: np.maximum(1, np.round(x))
km = np.maximum(0.5, np.round(K[I, J], 1))
mi = q(H[I, J] * 60)
G = coo_matrix((mi, (I, J)), (N, N)).tocsr()
G = G + G.T
KM = coo_matrix((km, (I, J)), (N, N)).tocsr()
KM = KM + KM.T
T, p = dijkstra(G, False, return_predecessors=True)
A = np.zeros((N, N))
for i in range(N):
    q2 = p[i].copy()
    r = q2 < 0
    q2[r] = np.where(r)[0]
    w = np.asarray(KM[np.arange(N), q2]).ravel()
    w[r] = 0
    while True:
        w = w + w[q2]
        z = q2[q2]
        if (z == q2).all():
            break
        q2 = z
    A[i] = w
m = (K > 20) & ~np.eye(N, dtype=bool)
e = (A[m] - K[m]) / K[m]
print('error km %: mediana', np.median(e) * 100, 'p5,p95,p99', np.percentile(e, [5, 95, 99]) * 100, 'abs medio', abs(e).mean() * 100)
# forma: camino por el grafo contraido
fin = g['fin']
viv = np.array(g['viv'])
n = g['n']
XY = g['XY']
P = g['P']
pos = np.array([XY[u] if u < n else P[u - n] for u in viv])
geo = [None] * len(I)
S0 = 0
for a in np.unique(I):
    k = np.where(I == a)[0]
    _, pr = dijkstra(g['G'], True, fin[a], return_predecessors=True, limit=float(H[a, J[k]].max() * 1.02 + 0.01))
    for x in k:
        u = fin[J[x]]
        L = [u]
        while pr[u] >= 0:
            u = pr[u]
            L.append(u)
        c = pos[L[::-1]]
        assert L[-1] == fin[a]
        s = shapely.get_coordinates(shapely.simplify(shapely.linestrings(c), 0.012)) if len(c) > 1 else c
        geo[x] = s[1:-1]
        S0 += len(s) - 2
print('puntos', S0, time.time() - t0)
pickle.dump((I, J, km, mi, geo), open('grafo2.pkl', 'wb'))
