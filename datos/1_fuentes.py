"""Descarga las fuentes públicas y deja listas las tablas que usan los demás pasos. Baja cerca de 700 MB."""

import json, subprocess, sys, zipfile, re, csv, html, concurrent.futures as cf
import fitz, pandas as pd, pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc
from pathlib import Path
from overture import R, grupos

DANE = 'https://www.dane.gov.co/files/'
GOV = 'https://www.datos.gov.co/resource/'
AUNAP = 'https://intranet.aunap.gov.co/wp-content/uploads/2025/10/'
FUENTES = {
    'divipola.json': GOV + 'gdxc-w37w.json?$limit=2000',
    'cp.json': GOV
    + 'xaxy-8nri.json?$limit=10000&$select=codigo_municipio,codigo_centro_poblado,nombre_centro_poblado,tipo_centro_poblado,longitud,latitud',
    'pob.xlsx': DANE + 'censo2018/proyecciones-de-poblacion/Municipal/PPED-AreaMun-2018-2042_VP.xlsx',
    'series.xlsx': DANE + 'operaciones/SIPSA/anex-SIPSA-SerieHistoricaMayorista-2026.xlsx',
    'ab2025.xlsx': DANE + 'operaciones/SIPSA/anex-Microdato-abastecimiento-2025.xlsx',
    'ab2026.xlsx': DANE + 'operaciones/SIPSA/anex-Microdato-abastecimiento-2026.xlsx',
    'inv.pdf': AUNAP + 'Balance-general-del-inventario-de-unidades-de-produccion-de-acuicultura.pdf',
    'chT.pdf': AUNAP + 'Produccion-de-Acuicultura-en-los-departamentos-de-Cordoba-Huila-y-Tolima.pdf',
}


def bajar(x):
    n, u = x
    if not Path(n).exists():
        subprocess.run(['curl', '-fsSL', '-g', '--retry', '3', '-o', n, u], check=True)


with cf.ThreadPoolExecutor(4) as ex:
    list(ex.map(bajar, FUENTES.items()))

for n in ('inv', 'chT'):
    t = [p.get_text() for p in fitz.open(n + '.pdf')]
    Path(n + '.txt').write_text('\n'.join(f'<<{i + 1}>>\n{x}' for i, x in enumerate(t)))

# Población de 2026 por municipio y área
p = pd.read_excel('pob.xlsx', sheet_name='PobMunicipalxÁrea', header=7)
c = p.columns
p = p[p[c[4]] == 2026]
T = p.pivot_table(index=c[2], columns=c[5], values=c[6])
T.index = T.index.astype(int).astype(str).str.zfill(5)
T.to_pickle('pob26.pkl')

# Precios mayoristas de 2026 en las centrales
d = pd.read_excel('series.xlsx', sheet_name='2026', header=5)
d.columns = ['f', 'g', 'p', 'cpc', 'm', 'dep', 'cd', 'mun', 'cm', 'precio'] + list(d.columns[10:])
d[d.g.astype(str).str.contains('PESC')].to_csv('pescados.csv', index=False)


# Pescado que llega a cada central. El archivo pasa de 100 MB: se lee como texto, que es mucho más rápido.
def hoja(y, h):
    z = zipfile.ZipFile(f'ab{y}.xlsx')
    wb = z.read('xl/workbook.xml').decode()
    rel = z.read('xl/_rels/workbook.xml.rels').decode()
    rid = re.search(r'<sheet [^>]*name="%s"[^>]*r:id="(\w+)"' % re.escape(h), wb).group(1)
    t = [m for m in re.findall(r'<Relationship [^>]*>', rel) if f'Id="{rid}"' in m][0]
    ruta = 'xl/' + re.search('Target="([^"]+)"', t).group(1).lstrip('/').replace('xl/', '')
    ss = [
        html.unescape(''.join(re.findall(r'<t[^>]*>([^<]*)</t>', x)))
        for x in re.findall(r'<si>(.*?)</si>', z.read('xl/sharedStrings.xml').decode(), re.S)
    ]
    cel = re.compile(r'<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)', re.S)
    f = z.open(ruta)
    b = ''
    out = []
    while True:
        x = f.read(1 << 22).decode('utf8', 'ignore')
        b += x
        filas = b.split('</row>')
        b = filas.pop()
        for r in filas:
            v = {}
            for a, at, q in cel.findall(r[r.rfind('<row') :]):
                m = re.search('<v>([^<]*)</v>', q or '')
                if m:
                    v[a] = ss[int(m[1])] if 't="s"' in at else m[1]
            if any(k.strip().upper() == 'PESCADOS' for k in v.values()):
                out.append([v.get(k, '') for k in 'ABCDEFGHIJ'])
        if not x:
            return out


if __name__ == '__main__':
    with cf.ProcessPoolExecutor(3) as ex:
        F = [ex.submit(hoja, y, h) for y, h in [(2025, '2.2'), (2025, '2.3'), (2026, '2.1'), (2026, '2.2'), (2026, '2.3')]]
        d = pd.DataFrame([r for f in F for r in f.result()])
    d.columns = ['m', 'f', 'd', 'mu', 'dn', 'mn', 'g', 'cpc', 'p', 'kg']
    d.kg = d.kg.astype(float)
    d['f'] = pd.to_datetime(d.f.astype(float), unit='D', origin='1899-12-30')
    d['mu'] = d.mu.str.strip("'")
    d[(d.f >= '2025-12-01') & (d.f < '2026-12-01')].to_pickle('ab.pkl')

    # Lugares de Overture en Colombia
    COL = ['id', 'confidence', 'brand', 'addresses', 'names', 'operating_status', 'taxonomy', 'bbox']

    def lugares(j):
        k, g = j
        t = pq.ParquetFile(R(*k), pre_buffer=True).read_row_group(g, columns=COL)
        return t.filter(pa.array([bool(a) and a[0].get('country') == 'CO' for a in t['addresses'].to_pylist()], pa.bool_())).to_pylist()

    with cf.ThreadPoolExecutor(8) as ex:
        T = [x for l in ex.map(lugares, grupos('places/type=place', -82, -66.8, -4.3, 13.6)) for x in l]
    pd.DataFrame(
        [
            (
                t['id'],
                t['confidence'],
                ((t['brand'] or {}).get('names') or {}).get('primary'),
                (t['names'] or {}).get('primary'),
                t['addresses'][0].get('locality'),
                t['addresses'][0].get('region'),
                t['operating_status'],
                (t['taxonomy'] or {}).get('primary'),
                t['bbox']['xmin'],
                t['bbox']['ymin'],
            )
            for t in T
        ],
        columns='id conf marca nombre loc reg est cat lng lat'.split(),
    ).to_pickle('lug.pkl')
