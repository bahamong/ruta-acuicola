# Cómo se generan los datos

Estos programas descargan las fuentes públicas y producen los archivos de `src/datos/nacional/`. Solo hacen falta para actualizar los datos: la aplicación ya los trae listos. [De dónde sale cada cifra](../docs/datos.md).

Requieren Python 3.12 o posterior, 8 GB de memoria y unos 2 GB de disco.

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
cp sal/*.json ../src/datos/nacional/

cd .. && npm run plan                # vuelve a calcular el plan de la primera visita
npm test
```

`mapa.py` dibuja el relieve y prepara los ríos y límites; solo cambia si se quiere otro estilo de mapa.

Al actualizar hay que revisar a mano tres cosas que no se descargan solas: la producción por departamento y las exportaciones, que están escritas en `7_catalogo.py`; la lista de plantas certificadas, en ese mismo archivo; y los fletes, en `src/motor/catalogo.ts`.
