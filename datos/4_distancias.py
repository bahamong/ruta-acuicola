"""Kilómetros y horas entre todas las cabeceras. Las que no tienen carretera se enlazan por río, mar o aire."""

import pickle, numpy as np, time, collections, multiprocessing as mp
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

a, b, d, h, n, XY, D = pickle.load(open('grafo.pkl', 'rb'))
T0 = time.time()
N = len(D)
P = D[['lng', 'lat']].values
e = np.array([0.995, 1.0])
_, c = connected_components(coo_matrix((h, (a, b)), (n, n)), False)
main = np.bincount(c).argmax()
sep = D.sep.values
_, cual = cKDTree(XY * e).query(P * e)
dc = D.sepcual.values
snap = np.where(sep <= 1.5, D.nodo.values, np.where(dc <= 1.5, cual, -1))
ds = np.where(sep <= 1.5, sep, np.where(dc <= 1.5, dc, 0))
ea, eb, ed, eh = [a], [b], [d], [h]
agua = []


def add(u, v, km, hr):
    ea.append([u])
    eb.append([v])
    ed.append([km])
    eh.append([hr])


mun = n + np.arange(N)
for i in range(N):
    if snap[i] >= 0:
        add(snap[i], mun[i], ds[i] * 1.3, ds[i] * 1.3 / 20 + 1e-6)
hv = lambda p, q: 111.19 * np.hypot((p[..., 0] - q[..., 0]) * np.cos(np.radians((p[..., 1] + q[..., 1]) / 2)), p[..., 1] - q[..., 1])
MI = np.where(c == main)[0]
TM = cKDTree(XY[MI] * e)
gr = collections.defaultdict(list)
for i in range(N):
    if snap[i] < 0:
        gr['x', i].append(i)
    elif c[snap[i]] != main:
        gr['c', c[snap[i]]].append(i)
print('grupos sin carretera a la red principal', len(gr))
pts = {}
modo = {i: None for i in range(N)}
for k, g in gr.items():
    q = np.where(c == k[1])[0] if k[0] == 'c' else np.array([mun[k[1]]])
    xy = XY[q] if k[0] == 'c' else P[[k[1]]]
    dd, j = TM.query(xy * e)
    m = dd.argmin()
    km = hv(xy[m], XY[MI[j[m]]])
    add(q[m], MI[j[m]], km * 1.25, 1 + km * 1.25 / 15)
    pts[k] = (q, xy)
    for i in g:
        modo[i] = ('aire' if D.cod_dpto[i] in ('91', '94', '97') else 'mar' if D.cod_dpto[i] == '88' else 'rio', float(km * 1.25))
    print(k, [D.nom_mpio[i] for i in g][:9], round(km, 1))
K = list(pts)
for x in K:  # cada grupo con sus 3 vecinos de agua más cercanos
    L = []
    for y in K:
        if x != y:
            dd, j = cKDTree(pts[y][1] * e).query(pts[x][1] * e)
            m = dd.argmin()
            L.append((dd[m] * 111.2, pts[x][0][m], pts[y][0][j[m]]))
    for km, u, v in sorted(L)[:3]:
        if km < 120:
            add(u, v, km * 1.25, 1 + km * 1.25 / 15)
A = np.concatenate(ea).astype(int)
B = np.concatenate(eb).astype(int)
W = np.concatenate(ed)
H = np.concatenate(eh)
n2 = n + N
# contraer cadenas de grado 2 y podar ramales sin cabecera
adj = [{} for _ in range(n2)]
for u, v, k, t in zip(A.tolist(), B.tolist(), W.tolist(), H.tolist()):
    if u != v and (v not in adj[u] or adj[u][v][1] > t):
        adj[u][v] = adj[v][u] = (k, t)
pila = [u for u in range(n) if len(adj[u]) <= 2]
while pila:
    u = pila.pop()
    q = adj[u]
    if len(q) == 0 or len(q) > 2:
        continue
    L = list(q.items())
    for v, _ in L:
        del adj[v][u]
    adj[u] = {}
    if len(L) == 2:
        (v, x), (w, y) = L
        s = (x[0] + y[0], x[1] + y[1])
        if w not in adj[v] or adj[v][w][1] > s[1]:
            adj[v][w] = adj[w][v] = s
    for v, _ in L:
        if v < n and len(adj[v]) <= 2:
            pila.append(v)
viv = [u for u in range(n2) if adj[u] or u >= n]
ix = {u: i for i, u in enumerate(viv)}
E = [(ix[u], ix[v], *s) for u in viv for v, s in adj[u].items()]
u, v, k, t = map(np.array, zip(*E))
nn = len(viv)
print('contraido', nn, len(E), time.time() - T0)
G = coo_matrix((t, (u, v)), (nn, nn)).tocsr()
KM = coo_matrix((k, (u, v)), (nn, nn)).tocsr()
fin = np.array([ix[x] for x in mun])


def f(I):
    t, p = dijkstra(G, True, fin[I], return_predecessors=True)
    R = []
    for r in range(len(I)):
        q = p[r].copy()
        raiz = q < 0
        q[raiz] = np.where(raiz)[0]
        w = np.asarray(KM[np.arange(nn), q]).ravel()
        w[raiz] = 0
        while True:
            w = w + w[q]
            q2 = q[q]
            if (q2 == q).all():
                break
            q = q2
        R.append(w[fin])
    return t[:, fin].astype('f4'), np.array(R, 'f4')


if __name__ == '__main__':
    with mp.get_context('fork').Pool(3) as px:
        R = px.map(f, np.array_split(np.arange(N), 60), 1)
    HH = np.vstack([r[0] for r in R])
    KK = np.vstack([r[1] for r in R])
    print(np.isfinite(HH).all(), time.time() - T0)
    pickle.dump((HH, KK, modo, D), open('matriz.pkl', 'wb'))
    I = {c: i for i, c in enumerate(D.cod_mpio)}
    for x, y, z in [
        ('11001', '05001', 415),
        ('11001', '76001', 460),
        ('11001', '08001', 1000),
        ('41001', '11001', 300),
        ('11001', '50001', 120),
        ('52001', '19001', 250),
        ('68001', '54001', 195),
        ('05001', '23001', 400),
        ('85001', '50001', 260),
        ('18001', '41001', 245),
        ('76001', '76109', 120),
        ('11001', '13688', 560),
        ('11001', '91001', 1090),
        ('27001', '05001', 230),
    ]:
        print(D.nom_mpio[I[x]], D.nom_mpio[I[y]], round(float(KK[I[x], I[y]])), z)
