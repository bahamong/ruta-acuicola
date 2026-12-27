"""Descarga las vías de Colombia (de autopista a vía sin clasificar) y las parte en tramos entre cruces."""

import pickle, concurrent.futures as cf, numpy as np, shapely, pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq
from overture import R, grupos

VEL = {'motorway': 80, 'trunk': 60, 'primary': 50, 'secondary': 40, 'tertiary': 30, 'unclassified': 20}


def baja(j):
    k, g = j
    return pq.ParquetFile(R(*k), pre_buffer=True).read_row_group(g, columns=['subtype', 'class', 'connectors', 'geometry', 'bbox'])


def proc(t):
    b = t['bbox'].combine_chunks()
    x = pc.struct_field(b, 'xmin')
    y = pc.struct_field(b, 'ymin')
    t = t.filter(
        pc.and_(
            pc.is_in(t['class'], pa.array(list(VEL))),
            pc.and_(pc.and_(pc.greater(x, -79.1), pc.less(x, -66.8)), pc.and_(pc.greater(y, -4.3), pc.less(y, 12.5))),
        )
    )
    out = []
    if not len(t):
        return out
    G = shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False))
    C = t['class'].to_pylist()
    for g, c, cl in zip(G, t['connectors'].to_pylist(), C):
        P = shapely.get_coordinates(g)
        if len(P) < 2 or not c:
            continue
        a, b2 = np.radians(P[:-1]), np.radians(P[1:])
        h = np.sin((b2[:, 1] - a[:, 1]) / 2) ** 2 + np.cos(a[:, 1]) * np.cos(b2[:, 1]) * np.sin((b2[:, 0] - a[:, 0]) / 2) ** 2
        d = 12742 * np.arcsin(np.sqrt(h))
        acc = np.r_[0, np.cumsum(d)]
        L = acc[-1]
        c = sorted(c, key=lambda q: q['at'])
        for p, q in zip(c, c[1:]):
            out.append((p['connector_id'], q['connector_id'], (q['at'] - p['at']) * L, cl))
        for q in c:
            out.append((q['connector_id'], None, float(np.interp(q['at'] * L, acc, P[:, 0])), float(np.interp(q['at'] * L, acc, P[:, 1]))))
    return out


J = grupos('transportation/type=segment', -79.1, -66.8, -4.3, 12.5)
E = []
N = {}
with cf.ThreadPoolExecutor(10) as ex, cf.ProcessPoolExecutor(3) as px:
    fs = []
    for t in ex.map(baja, J):
        fs.append(px.submit(proc, t))
    for f in fs:
        for r in f.result():
            if r[1] is None:
                N[r[0]] = (r[2], r[3])
            else:
                E.append(r)
pickle.dump((E, N), open('vias.pkl', 'wb'))
print(len(E), len(N), sum(e[2] for e in E))
