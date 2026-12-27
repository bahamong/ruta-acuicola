"""Dibuja el relieve de Colombia y prepara sus ríos y límites para el mapa.

Uso:  python datos/mapa.py CARPETA_TEMPORAL
Necesita numpy y pillow. Fuentes: Terrain Tiles (AWS Open Data) y Natural Earth.
"""

import concurrent.futures as cf
import io
import json
import math
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

RAIZ = Path(__file__).resolve().parent.parent
TMP = Path(sys.argv[1] if len(sys.argv) > 1 else 'datos/tmp')
TMP.mkdir(parents=True, exist_ok=True)
Z = 8
OESTE, ESTE, SUR, NORTE = -80.2, -66.0, -4.9, 13.2
ESCALA = 0.55
NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'


def bajar(url, nombre):
    f = TMP / nombre
    if not f.exists():
        f.write_bytes(urllib.request.urlopen(url, timeout=60).read())
    return f.read_bytes()


def x_de(lng):
    return (lng + 180) / 360 * 2**Z


def y_de(lat):
    return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**Z


X0, X1, Y0, Y1 = int(x_de(OESTE)), int(x_de(ESTE)), int(y_de(NORTE)), int(y_de(SUR))


def tesela(xy):
    x, y = xy
    d = bajar(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png', f'{Z}-{x}-{y}.png')
    a = np.asarray(Image.open(io.BytesIO(d)).convert('RGB')).astype(np.float32)
    return x, y, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


e = np.zeros(((Y1 - Y0 + 1) * 256, (X1 - X0 + 1) * 256), np.float32)
with cf.ThreadPoolExecutor(12) as p:
    for x, y, a in p.map(tesela, [(x, y) for x in range(X0, X1 + 1) for y in range(Y0, Y1 + 1)]):
        e[(y - Y0) * 256 : (y - Y0 + 1) * 256, (x - X0) * 256 : (x - X0 + 1) * 256] = a


def px(lng, lat):
    return (x_de(lng) - X0) * 256, (y_de(lat) - Y0) * 256


x0, y0 = map(round, px(OESTE, NORTE))
x1, y1 = map(round, px(ESTE, SUR))
e = e[y0:y1, x0:x1]
e = np.asarray(Image.fromarray(e).resize((int(e.shape[1] * ESCALA), int(e.shape[0] * ESCALA)), Image.BOX))
H, W = e.shape


def lat_de(fila):
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (Y0 + fila / 256) / 2**Z))))


print(
    'LIMITES_RELIEVE',
    [round(lat_de(y1), 6), round((X0 + x0 / 256) / 2**Z * 360 - 180, 6)],
    [round(lat_de(y0), 6), round((X0 + x1 / 256) / 2**Z * 360 - 180, 6)],
    e.shape,
)

# Máscara del país, para que Colombia resalte sobre sus vecinos.
paises = json.loads(bajar(NE + 'ne_10m_admin_0_countries.geojson', 'paises.json'))['features']
colombia = next(f for f in paises if f['properties']['ADM0_A3'] == 'COL')['geometry']['coordinates']
mascara = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(mascara)
for poli in colombia:
    pts = [((a - x0) * ESCALA, (b - y0) * ESCALA) for a, b in (px(*q[:2]) for q in poli[0])]
    d.polygon(pts, fill=255)
dentro = (np.asarray(mascara) / 255.0)[..., None]

mar = e <= 0
alt = np.clip(e, 0, None)
gy, gx = np.gradient(alt, 610 / ESCALA)


def sombra(az, inclina, k):
    s = np.arctan(k * np.hypot(gx, gy))
    a = np.arctan2(gy, -gx)
    z = math.radians(90 - inclina)
    r = math.radians(360 - az + 90)
    return np.clip(math.cos(z) * np.cos(s) + math.sin(z) * np.sin(s) * np.cos(r - a), 0, 1)


luz = (0.65 * sombra(315, 42, 5.5) + 0.35 * sombra(20, 50, 5.5)) / (0.65 * math.cos(math.radians(48)) + 0.35 * math.cos(math.radians(40)))
color = lambda s: np.array([int(s[i : i + 2], 16) for i in (1, 3, 5)], float)


def pintar(nombre, alturas, fondo, agua, fuera, oscuro, claro):
    t = np.stack([np.interp(alt, [a for a, _ in alturas], [color(c)[i] for _, c in alturas]) for i in range(3)], -1)
    dif = (luz - 1)[..., None]
    t = np.where(dif < 0, t * (1 + dif * oscuro), t + (255 - t) * np.clip(dif * claro, 0, 1))
    t = np.where(mar[..., None] & (dentro < 0.5), color(agua), t * (dentro + (1 - dentro) * fuera) + color(fondo) * (1 - dentro) * (1 - fuera))
    yy, xx = np.mgrid[0:H, 0:W]
    b = np.clip(np.minimum(np.minimum(xx, W - 1 - xx), np.minimum(yy, H - 1 - yy)) / 90.0, 0, 1)
    b = (b * b * (3 - 2 * b))[..., None]
    t = t * b + color(fondo) * (1 - b)
    Image.fromarray(np.clip(t, 0, 255).astype('uint8')).save(RAIZ / f'public/relieve-{nombre}.webp', quality=58, method=6)


pintar(
    'claro',
    [(0, '#D2E4D5'), (300, '#DBE9DA'), (900, '#E4ECDC'), (2000, '#EEEEDF'), (3200, '#F5F2E8'), (4800, '#FFFFFF')],
    '#E3ECE5',
    '#D3E2E4',
    0.42,
    0.55,
    0.5,
)
pintar(
    'oscuro',
    [(0, '#14302A'), (300, '#17372F'), (900, '#1C3F36'), (2000, '#244A40'), (3200, '#30574C'), (4800, '#45695E')],
    '#0F211C',
    '#0B1A1E',
    0.35,
    0.75,
    0.10,
)


def simple(l, tol):
    if len(l) < 3:
        return l
    (ax, ay), (bx, by) = l[0], l[-1]
    n = math.hypot(bx - ax, by - ay)
    dist = [abs((by - ay) * (p[0] - ax) - (bx - ax) * (p[1] - ay)) / n if n > 1e-8 else math.hypot(p[0] - ax, p[1] - ay) for p in l]
    i = max(range(len(l)), key=dist.__getitem__)
    return [l[0], l[-1]] if dist[i] < tol else simple(l[: i + 1], tol)[:-1] + simple(l[i:], tol)


def compactar(l, tol):
    """Puntos en milésimas de grado: el primero absoluto y los demás como diferencia."""
    s = simple([p[:2] for p in l], tol)
    r, py_, px_ = [], 0, 0
    for a, b in s:
        y, x = round(b * 1000), round(a * 1000)
        r += [y - py_, x - px_]
        py_, px_ = y, x
    return r


def lineas(f):
    g = f['geometry']
    if not g:
        return []
    return [g['coordinates']] if g['type'] == 'LineString' else g['coordinates'] if g['type'] == 'MultiLineString' else []


hi, wi = H, W
en_pais = np.asarray(mascara) > 0


def cae(p):
    a, b = px(*p)
    i, j = int((b - y0) * ESCALA), int((a - x0) * ESCALA)
    return 0 <= i < hi and 0 <= j < wi and en_pais[max(0, i - 2) : i + 3, max(0, j - 2) : j + 3].any()


rios = []
for f in json.loads(bajar(NE + 'ne_10m_rivers_lake_centerlines.geojson', 'rios.json'))['features']:
    for l in lineas(f):
        tramo = []
        for q in l + [[999, 80]]:
            if q[0] < 900 and OESTE < q[0] < ESTE and SUR < q[1] < NORTE and cae(q[:2]):
                tramo.append(q[:2])
            else:
                if len(tramo) > 1:
                    rios.append(compactar(tramo, 0.006))
                tramo = []
internos = json.loads(bajar(NE + 'ne_10m_admin_1_states_provinces_lines.geojson', 'deptos.json'))['features']
limites = [
    compactar(l, 0.004) for f in internos if (f['properties'].get('ADM0_NAME') or f['properties'].get('adm0_name')) == 'Colombia' for l in lineas(f)
]
borde = [compactar(poli[0], 0.0025 if len(poli[0]) < 200 else 0.005) for poli in colombia]
salida = {'rios': rios, 'limites': limites, 'borde': borde}
(RAIZ / 'src/datos/geografia.json').write_text(json.dumps(salida, separators=(',', ':')))
print({k: (len(v), sum(map(len, v)) // 2) for k, v in salida.items()})
