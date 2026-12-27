"""Recorrido exacto de cada vía entre municipios, por las carreteras reales y respetando su sentido.

Las vías comparten muchos trozos: cada trozo se guarda una sola vez y cada vía es una lista de trozos.
"""

import multiprocessing as mp
import pickle
import runpy
import time
from pathlib import Path

import numpy as np
import pandas as pd
import shapely
from binario import dif, empacar
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra

g = runpy.run_path(str(Path(__file__).with_name('4_distancias.py')), run_name='mod')
T0 = time.time()
I, J, KMe, _, _ = pickle.load(open('grafo2.pkl', 'rb'))
_, N = pickle.load(open('vias.pkl', 'rb'))
C = np.load('calles.npz')
VEL = np.array([80, 60, 50, 40, 30, 20])
n, n2, XY, P, mun = g['n'], g['n2'], g['XY'], g['P'], g['mun']
POS = np.vstack([XY, P])

# Nodos del paso 3 por el código de su cruce.
codigo = pd.util.hash_array(np.array(list(N), dtype=object))
del N
orden = np.argsort(codigo)
def nodo(h):
    k = np.searchsorted(codigo[orden], h).clip(0, n - 1)
    r = orden[k]
    return np.where(codigo[r] == h, r, -1)


s = np.where(C['clase'] <= 5)[0]
u, v = nodo(C['a'][s]), nodo(C['b'][s])
ok = (u >= 0) & (v >= 0) & (u != v)
s, u, v = s[ok], u[ok], v[ok]
t = C['km'][s] / VEL[C['clase'][s]] + 1e-7
CONTRA = 4  # ir en contravía cuesta tanto que solo pasa si los datos no dejan otra salida
se = C['sentido'][s]
desde = np.r_[u, v]
hasta = np.r_[v, u]
costo = np.r_[np.where(se == 2, t * CONTRA, t), np.where(se == 1, t * CONTRA, t)]
tramo = np.r_[s + 1, -s - 1]
# Enlaces que no son carretera: cabecera con su cruce, río, mar y avión.
for a, b, h in zip(g['ea'][1:], g['eb'][1:], g['eh'][1:]):
    desde = np.r_[desde, a, b]
    hasta = np.r_[hasta, b, a]
    costo = np.r_[costo, h, h]
    tramo = np.r_[tramo, 0, 0]
o = np.lexsort((costo, hasta, desde))
desde, hasta, costo, tramo = desde[o], hasta[o], costo[o], tramo[o]
k = np.r_[True, (desde[1:] != desde[:-1]) | (hasta[1:] != hasta[:-1])]
desde, hasta, costo, tramo = desde[k], hasta[k], costo[k], tramo[k]
clave = desde.astype('i8') * n2 + hasta
G = csr_matrix((costo, (desde, hasta)), (n2, n2))
print('red', len(costo), round(time.time() - T0), 's', flush=True)


def caminos(a):
    ks = np.where(I == a)[0]
    lim = float(g_h[ks].max() * 1.6 + 0.2)
    d, p = dijkstra(G, True, mun[a], return_predecessors=True, limit=lim)
    r = []
    for x in ks:
        w = mun[J[x]]
        L = [w]
        while p[w] >= 0:
            w = p[w]
            L.append(w)
        assert L[-1] == mun[a], (a, J[x], d[mun[J[x]]], lim)
        r.append((x, np.array(L[::-1], 'i4')))
    return r


HH = pickle.load(open('matriz.pkl', 'rb'))[0]
g_h = np.maximum(HH[I, J], HH[J, I])
del HH

if __name__ == '__main__':
    with mp.get_context('fork').Pool(4) as px:
        rutas = dict(x for l in px.imap_unordered(caminos, np.unique(I), 4) for x in l)
    rutas = [rutas[x] for x in range(len(I))]
    print('caminos', sum(map(len, rutas)), round(time.time() - T0), 's', flush=True)
    # Trozos: se corta donde los caminos se separan o terminan.
    pares = np.unique(np.concatenate([np.sort(np.c_[r[:-1], r[1:]], 1) for r in rutas]), axis=0)
    grado = np.bincount(pares.ravel(), minlength=n2)
    corte = grado != 2
    corte[mun] = True
    for r in rutas:
        corte[r[[0, -1]]] = True
    trozos, formas, vias = {}, [], []
    CX, CN = C['xy'], np.r_[0, np.cumsum(C['n'])]
    def tramos(r):
        i = np.searchsorted(clave, r[:-1].astype('i8') * n2 + r[1:])
        return tramo[i]
    for r in rutas:
        q = np.where(corte[r])[0]
        lista = []
        for i, j in zip(q, q[1:]):
            m = r[i : j + 1]
            al = (m[0], m[1], m[-1])
            rev = (m[-1], m[-2], m[0])
            if al in trozos:
                lista.append(trozos[al] + 1)
            elif rev in trozos:
                lista.append(-trozos[rev] - 1)
            else:
                partes = []
                for e, a, b in zip(tramos(m), m, m[1:]):
                    if e == 0:
                        partes.append(np.round(POS[[a, b]] * 1e6))
                    else:
                        w = CX[CN[abs(e) - 1] : CN[abs(e)]]
                        partes.append(w if e > 0 else w[::-1])
                trozos[al] = len(formas)
                lista.append(len(formas) + 1)
                formas.append(np.concatenate(partes) / 1e6)
        vias.append(lista)
    L = [shapely.linestrings(f) for f in formas]
    km = np.array([np.hypot(np.diff(f[:, 0]) * np.cos(np.radians(f[:-1, 1])), np.diff(f[:, 1])).sum() * 111.2 for f in formas])
    print('trozos', len(formas), 'puntos', sum(map(len, formas)), round(km.sum()), 'km;', sum(map(len, vias)), 'usos')
    tot = np.array([sum(km[abs(x) - 1] for x in l) for l in vias])
    print('largo dibujado / km del modelo', np.percentile(tot / KMe, [1, 5, 50, 95, 99]).round(3))
    # Las vías salen en el orden de `vias.json`.
    orden_vias = np.lexsort((J, I))
    refs = [vias[x] for x in orden_vias]
    listas = [[len(refs)], [len(r) for r in refs], dif(np.concatenate([np.array(r) for r in refs]))]
    # Con el país a la vista basta una forma de 40 m de precisión; de cerca, una de 5 m.
    for nombre, tol, escala in (('medio', 4e-4, 1e4), ('fino', 5e-5, 1e5)):
        c, dueno = shapely.get_coordinates(shapely.simplify(L, tol), return_index=True)
        c = np.round(c * escala).astype('i8')
        z = empacar([[len(L)], np.bincount(dueno), dif(c[:, 1]), dif(c[:, 0]), *(listas if nombre == 'medio' else [])])
        Path(f'sal/formas-{nombre}.bin').write_bytes(z)
        print(nombre, len(c), 'puntos', len(z) // 1000, 'kB')
    print(round(time.time() - T0), 's')
