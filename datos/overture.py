"""Lectura parcial de Overture Maps desde su almacén público."""

import requests, io, sys, time, concurrent.futures as cf, xml.etree.ElementTree as E
import pyarrow.parquet as pq

# Lee solo los trozos necesarios de los archivos de Overture, sin bajarlos enteros.
B = 'https://overturemaps-us-west-2.s3.amazonaws.com/'
s = requests.Session()


class R(io.RawIOBase):
    def __init__(o, k, n):
        o.u = B + k
        o.n = n
        o.p = 0

    def seekable(o):
        return True

    def readable(o):
        return True

    def tell(o):
        return o.p

    def seek(o, a, w=0):
        o.p = a if w == 0 else (o.p + a if w == 1 else o.n + a)
        return o.p

    def read(o, z=-1):
        if z < 0:
            z = o.n - o.p
        if z == 0:
            return b''
        for i in range(4):
            try:
                r = requests.get(o.u, headers={'Range': f'bytes={o.p}-{o.p + z - 1}'}, timeout=60)
                r.raise_for_status()
                break
            except Exception as e:
                if i == 3:
                    raise
                time.sleep(1)
        o.p += len(r.content)
        return r.content


VERSION = 'release/2026-12-16.0'
NS = '{http://s3.amazonaws.com/doc/2006-03-01/}'


def archivos(tema):
    x = E.fromstring(s.get(B + f'?list-type=2&prefix={VERSION}/theme={tema}/').content)
    return [(c.find(NS + 'Key').text, int(c.find(NS + 'Size').text)) for c in x.findall(NS + 'Contents')]


def grupos(tema, oeste, este, sur, norte):
    """Bloques de cada archivo que tocan el recuadro."""

    def uno(k):
        m = pq.ParquetFile(R(*k)).metadata
        ix = {m.row_group(0).column(j).path_in_schema: j for j in range(m.num_columns)}
        out = []
        for g in range(m.num_row_groups):
            r = m.row_group(g)
            st = lambda c: r.column(ix[c]).statistics
            if st('bbox.xmin').min <= este and st('bbox.xmin').max >= oeste and st('bbox.ymin').min <= norte and st('bbox.ymin').max >= sur:
                out.append(g)
        return [(k, g) for g in out]

    with cf.ThreadPoolExecutor(8) as ex:
        return [j for l in ex.map(uno, archivos(tema)) for j in l]
