"""Descarga la forma exacta de todas las vías, incluidas calles y caminos rurales, partidas entre cruces.

Los pasos 2 a 5 solo guardan distancias entre cruces: aquí se guarda por dónde pasa cada tramo.
"""

import concurrent.futures as cf
import json
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq
import shapely
from overture import R, grupos

CLASES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'track', 'unknown']
OESTE, ESTE, SUR, NORTE = -82, -66.8, -4.3, 13.5

borde = json.loads((Path(__file__).parent / '../src/datos/geografia.json').read_text())['borde']
PAIS = shapely.union_all([shapely.make_valid(shapely.Polygon(np.cumsum(np.array(d).reshape(-1, 2), 0)[:, ::-1] / 1000)) for d in borde if len(d) >= 8]).buffer(0.05)
shapely.prepare(PAIS)


def prohibida(reglas):
    """Vías por donde ningún carro particular pasa: carriles de bus, peatonales."""
    for r in reglas or []:
        w = r['when'] or {}
        if r['access_type'] == 'denied' and not r['between'] and not any(w.get(k) for k in ('during', 'heading', 'using', 'recognized', 'vehicle')):
            if not w.get('mode') or 'motor_vehicle' in w['mode']:
                return True
    return False


def sentido(reglas):
    """0 en los dos sentidos, 1 solo como está dibujada, 2 solo al contrario."""
    for r in reglas or []:
        w = r['when'] or {}
        if r['access_type'] == 'denied' and w.get('heading') and not any(w.get(k) for k in ('during', 'using', 'recognized', 'vehicle', 'mode')):
            return 1 if w['heading'] == 'backward' else 2
    return 0


def bajar(j):
    k, g = j
    t = pq.ParquetFile(R(*k), pre_buffer=True).read_row_group(g, columns=['subtype', 'class', 'connectors', 'geometry', 'bbox', 'access_restrictions'])
    b = t['bbox'].combine_chunks()
    x, y = pc.struct_field(b, 'xmin'), pc.struct_field(b, 'ymin')
    caja = pc.and_(pc.and_(pc.greater(x, OESTE), pc.less(x, ESTE)), pc.and_(pc.greater(y, SUR), pc.less(y, NORTE)))
    return t.filter(pc.and_(pc.is_in(t['class'], pa.array(CLASES)), caja)).select(['class', 'connectors', 'geometry', 'access_restrictions'])


def partir(t):
    """Tramos entre cruces: (cruce, cruce, km, clase) y sus puntos en microgrados."""
    A, B, KM, CL, N, P, SE = [], [], [], [], [], [], []
    if not len(t):
        return None
    G = shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False))
    p0 = shapely.get_coordinates(shapely.get_point(G, 0))
    toca = shapely.contains_xy(PAIS, p0[:, 0], p0[:, 1]) if len(p0) == len(G) else np.ones(len(G), bool)
    for g, con, clase, reglas, ok in zip(G, t['connectors'].to_pylist(), t['class'].to_pylist(), t['access_restrictions'].to_pylist(), toca):
        # Fuera del país solo interesan las carreteras.
        if not con or len(con) < 2 or (not ok and CLASES.index(clase) > 5) or prohibida(reglas):
            continue
        p = shapely.get_coordinates(g)
        if len(p) < 2:
            continue
        se = sentido(reglas)
        a, b = np.radians(p[:-1]), np.radians(p[1:])
        h = np.sin((b[:, 1] - a[:, 1]) / 2) ** 2 + np.cos(a[:, 1]) * np.cos(b[:, 1]) * np.sin((b[:, 0] - a[:, 0]) / 2) ** 2
        s = np.r_[0, np.cumsum(12742 * np.arcsin(np.sqrt(h)))]
        con = sorted(con, key=lambda q: q['at'])
        for u, v in zip(con, con[1:]):
            s0, s1 = u['at'] * s[-1], v['at'] * s[-1]
            if s1 <= s0 or u['connector_id'] == v['connector_id']:
                continue
            m = (s > s0) & (s < s1)
            q = np.c_[
                np.r_[np.interp(s0, s, p[:, 0]), p[m, 0], np.interp(s1, s, p[:, 0])],
                np.r_[np.interp(s0, s, p[:, 1]), p[m, 1], np.interp(s1, s, p[:, 1])],
            ]
            A.append(u['connector_id'])
            B.append(v['connector_id'])
            KM.append(s1 - s0)
            CL.append(CLASES.index(clase))
            SE.append(se)
            N.append(len(q))
            P.append(q)
    if not A:
        return None
    return (
        pd.util.hash_array(np.array(A, dtype=object)), pd.util.hash_array(np.array(B, dtype=object)),
        np.array(KM, 'f4'), np.array(CL, 'u1'), np.array(SE, 'u1'), np.array(N, 'i4'), np.round(np.concatenate(P) * 1e6).astype('i4'),
    )


if __name__ == '__main__':
    J = grupos('transportation/type=segment', OESTE, ESTE, SUR, NORTE)
    print(len(J), 'bloques')
    with cf.ThreadPoolExecutor(12) as ex, cf.ProcessPoolExecutor(4) as px:
        fs = [px.submit(partir, t) for t in ex.map(bajar, J)]
        r = []
        for i, f in enumerate(fs):
            r.append(f.result())
            if i % 20 == 0:
                print(i, 'bloques listos', flush=True)
    a, b, km, clase, sentidos, n, xy = (np.concatenate(x) for x in zip(*[q for q in r if q]))
    np.savez('calles.npz', a=a, b=b, km=km, clase=clase, sentido=sentidos, n=n, xy=xy)
    print(len(a), 'tramos', len(xy), 'puntos', round(float(km.sum())), 'km', dict(zip(CLASES, np.bincount(clase))))
