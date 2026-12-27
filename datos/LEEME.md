# Cómo se generan los datos

Estos programas descargan las fuentes públicas y producen los archivos de `src/datos/nacional/`. Solo hacen falta para actualizar los datos: la aplicación ya los trae listos. [De dónde sale cada cifra](../docs/datos.md).

Requieren Python 3.12 o posterior, 16 GB de memoria y unos 3 GB de disco.

```bash
python -m venv .venv && . .venv/bin/activate
pip install numpy pandas scipy shapely pyarrow requests openpyxl pymupdf pillow

mkdir trabajo && cd trabajo          # aquí quedan las descargas y los pasos intermedios
python ../datos/1_fuentes.py
python ../datos/2_vias.py
python ../datos/3_cabeceras.py
python ../datos/4_distancias.py
python ../datos/5_red.py
python ../datos/6_granjas.py
python ../datos/7_catalogo.py
python ../datos/8_calles.py
python ../datos/9_formas.py
python ../datos/10_malla.py
cp sal/*.json sal/*.bin ../src/datos/nacional/
rm ../src/datos/nacional/calles/*.bin && cp sal/calles/*.bin ../src/datos/nacional/calles/

cd .. && npm run plan                # vuelve a calcular el plan de la primera visita
npm test
```

Los tres últimos preparan las rutas: `8_calles.py` baja la forma de todas las vías y calles, `9_formas.py` traza por dónde pasa cada vía entre municipios y `10_malla.py` reparte las calles en hojas. Hay que correrlos siempre después de `5_red.py`, porque las formas van en el mismo orden que las vías.

`mapa.py` dibuja el relieve y prepara los ríos y límites; solo cambia si se quiere otro estilo de mapa.

Al actualizar hay que revisar a mano tres cosas que no se descargan solas: la producción por departamento y las exportaciones, que están escritas en `7_catalogo.py`; la lista de plantas certificadas, en ese mismo archivo; y los fletes, en `src/motor/catalogo.ts`.
