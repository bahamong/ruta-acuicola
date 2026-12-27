"""Calles y caminos de todo el país como red para buscar rutas, en hojas pequeñas que se cargan por separado.

Cada hoja es un cuadro del mapa. Donde hay más calles los cuadros son más pequeños.
"""

import json
import multiprocessing as mp
import os
import shutil
import time
from pathlib import Path

import numpy as np
import shapely
from binario import dif, empacar
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

T0 = time.time()
TOLERANCIA = 5e-5  # unos 5 m
MAXIMO = 24_000  # tramos por hoja
LADO = 1.0  # grados de los cuadros grandes
SALIDA = Path('sal/calles')

borde = json.loads((Path(__file__).parent / '../src/datos/geografia.json').read_text())['borde']
PAIS = shapely.union_all([shapely.make_valid(shapely.Polygon(np.cumsum(np.array(d).reshape(-1, 2), 0)[:, ::-1] / 1000)) for d in borde if len(d) >= 8]).buffer(0.03)
shapely.prepare(PAIS)


def leer():
    C = np.load('calles.npz')
    fin = np.cumsum(C['n'])
    ini = fin - C['n']
    xy = C['xy']
    p0 = xy[ini] / 1e6
    ok = shapely.contains_xy(PAIS, p0[:, 0], p0[:, 1])
    nid = np.round(np.r_[xy[ini], xy[fin - 1]] / 10).astype('i8')
    _, k = np.unique(nid[:, 0] * 10_000_000 + nid[:, 1], return_inverse=True)
    m = len(ini)
    a, b = k[:m], k[m:]
    n = k.max() + 1
    ok &= (a != b) | (C['n'] > 2)
    _, c = connected_components(coo_matrix((np.ones(ok.sum()), (a[ok], b[ok])), (n, n)), False)
    km = np.bincount(c[a[ok]], C['km'][ok], c.max() + 1)
    ok &= km[c[a]] > 4  # calles sueltas que no llegan a ninguna parte
    return a, b, C['clase'], C['sentido'], C['km'], ini, fin, xy, ok


def unir(a, b, clase, sentido, ok):
    """Junta los tramos seguidos que no tienen cruce entre ellos."""
    e = np.where(ok)[0]
    n = max(a.max(), b.max()) + 1
    grado = np.bincount(np.r_[a[e], b[e]], minlength=n)
    o = np.argsort(np.r_[a[e], b[e]], kind='stable')
    ee = np.r_[e, e][o]
    ini = np.r_[0, np.cumsum(grado)]
    e0, e1 = np.zeros(n, 'i8'), np.zeros(n, 'i8')
    dos = np.where(grado == 2)[0]
    e0[dos], e1[dos] = ee[ini[dos]], ee[ini[dos] + 1]
    # Sentido relativo al nodo: 1 sale, 2 entra.
    def rel(x, u):
        return np.where(sentido[x] == 0, 0, np.where((a[x] == u) == (sentido[x] == 1), 1, 2))
    r0, r1 = rel(e0[dos], dos), rel(e1[dos], dos)
    pasa = np.zeros(n, bool)
    pasa[dos] = (e0[dos] != e1[dos]) & (clase[e0[dos]] == clase[e1[dos]]) & (r0 + r1 == np.where(r0 == 0, 0, 3)) & ((r0 == 0) == (r1 == 0))
    A, B, E0, E1, PA = a.tolist(), b.tolist(), e0.tolist(), e1.tolist(), pasa.tolist()
    visto = bytearray(len(a))
    cadenas = []
    def seguir(x, u):
        """Desde el nodo u por el tramo x."""
        L = []
        while True:
            visto[x] = 1
            if A[x] == u:
                L.append(x + 1)
                w = B[x]
            else:
                L.append(-x - 1)
                w = A[x]
            if not PA[w]:
                return L
            x = E1[w] if E0[w] == x else E0[w]
            if visto[x]:
                return L
            u = w
    E = e.tolist()
    for x in E:
        if not visto[x]:
            if not PA[A[x]]:
                cadenas.append(seguir(x, A[x]))
            elif not PA[B[x]]:
                cadenas.append(seguir(x, B[x]))
    for x in E:  # vueltas sin ningún cruce
        if not visto[x]:
            cadenas.append(seguir(x, A[x]))
    return cadenas


def geometria(cadenas, ini, fin, xy):
    s = np.concatenate([np.array(c) for c in cadenas])
    x = np.abs(s) - 1
    largo = fin[x] - ini[x]
    base = np.r_[0, np.cumsum(largo)]
    j = np.arange(base[-1]) - np.repeat(base[:-1], largo)
    adelante = np.repeat(s > 0, largo)
    q = np.where(adelante, np.repeat(ini[x], largo) + j, np.repeat(fin[x] - 1, largo) - j)
    p = xy[q] / 1e6
    cad = np.repeat(np.repeat(np.arange(len(cadenas)), [len(c) for c in cadenas]), largo)
    return shapely.linestrings(p, indices=cad)


def guardar(hoja):
    nombre, L, clase, sentido, m = hoja
    c, dueno = shapely.get_coordinates(L, return_index=True)
    c = np.round(c * 1e5).astype('i8')
    n = np.bincount(dueno, minlength=len(L))
    ini = np.r_[0, np.cumsum(n)[:-1]]
    fin = np.cumsum(n) - 1
    puntas = c[np.r_[ini, fin]]
    # Los nodos van en orden de recorrido para que las diferencias sean pequeñas.
    G = 200
    fila = puntas[:, 1] // G
    col = puntas[:, 0] * np.where(fila % 2, -1, 1)
    u, k = np.unique(np.c_[fila, col, puntas[:, 1]], axis=0, return_inverse=True)
    k = k.ravel()
    lat = u[:, 2]
    lng = u[:, 1] * np.where(u[:, 0] % 2, -1, 1)
    a, b = k[: len(L)], k[len(L) :]
    # Cada tramo sale de su nodo menor.
    gira = b < a
    o = np.lexsort((np.maximum(a, b), np.minimum(a, b)))
    a2, b2 = np.where(gira, b, a)[o], np.where(gira, a, b)[o]
    s2 = np.where(gira & (sentido > 0), 3 - sentido, sentido)[o]
    dentro_lat, dentro_lng = [], []
    for i in o:
        p = c[ini[i] : fin[i] + 1]
        if gira[i]:
            p = p[::-1]
        d = np.diff(p[:-1], axis=0)
        dentro_lat.append(d[:, 1])
        dentro_lng.append(d[:, 0])
    partes = [
        [len(lat), len(L)], dif(lat), dif(lng), dif(a2), b2 - a2, clase[o].astype('i8') * 3 + s2, m[o], n[o] - 2,
        np.concatenate(dentro_lat), np.concatenate(dentro_lng),
    ]
    z = empacar(partes)
    (SALIDA / f'{nombre}.bin').write_bytes(z)
    return nombre, len(L), len(lat), len(z)


if __name__ == '__main__':
    a, b, clase, sentido, km, ini, fin, xy, ok = leer()
    print('tramos', ok.sum(), round(time.time() - T0), 's', flush=True)
    cad = unir(a, b, clase, sentido, ok)
    print('unidos', len(cad), round(time.time() - T0), 's', flush=True)
    L = geometria(cad, ini, fin, xy)
    prim = np.array([abs(c[0]) - 1 for c in cad])
    signo = np.array([c[0] > 0 for c in cad])
    cl = clase[prim]
    se = np.where((sentido[prim] > 0) & ~signo, 3 - sentido[prim], sentido[prim]).astype('i8')
    cuantos = np.array([len(c) for c in cad])
    met = np.maximum(1, np.round(np.add.reduceat(km[np.abs(np.concatenate([np.array(c) for c in cad])) - 1], np.r_[0, np.cumsum(cuantos)[:-1]]) * 1000)).astype('i8')
    L = shapely.simplify(L, TOLERANCIA)
    q = shapely.get_coordinates(shapely.get_point(L, 0))
    print('puntos', shapely.get_num_coordinates(L).sum(), round(met.sum() / 1000), 'km', round(time.time() - T0), 's', flush=True)
    hojas = []
    def partir(i, x, y, lado, nivel):
        if not len(i):
            return
        if len(i) <= MAXIMO or nivel == 6:
            hojas.append((f'{nivel}_{round((x + 82) / lado)}_{round((y + 5) / lado)}', i))
            return
        l = lado / 2
        for dx in (0, 1):
            for dy in (0, 1):
                m = (q[i, 0] >= x + dx * l) & (q[i, 0] < x + (dx + 1) * l) & (q[i, 1] >= y + dy * l) & (q[i, 1] < y + (dy + 1) * l)
                partir(i[m], x + dx * l, y + dy * l, l, nivel + 1)
    cx, cy = np.floor(q[:, 0] + 82).astype(int), np.floor(q[:, 1] + 5).astype(int)
    for c in np.unique(cx * 100 + cy):
        partir(np.where(cx * 100 + cy == c)[0], c // 100 - 82, c % 100 - 5, LADO, 0)
    shutil.rmtree(SALIDA, ignore_errors=True)
    os.makedirs(SALIDA)
    with mp.get_context('fork').Pool(4) as px:
        r = px.map(guardar, [(h, L[i], cl[i], se[i], met[i]) for h, i in hojas], 1)
    z = np.array([x[3] for x in r])
    print(len(r), 'hojas', z.sum() // 1000, 'kB; la mayor', z.max() // 1000, 'kB; mediana', int(np.median(z)) // 1000, 'kB', round(time.time() - T0), 's')
