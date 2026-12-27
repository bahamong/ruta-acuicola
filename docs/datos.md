# De dónde salen los datos

La aplicación trae los 1.122 municipios, distritos y áreas no municipalizadas del DANE, con 515 zonas de granjas, 51 acopios, 2.551 tiendas, 7.057 centros poblados, 6.538 tramos de vía entre municipios y 1,4 millones de tramos de calle. Corte de los datos: diciembre de 2026.

Nadie publica cuánto pescado de cultivo se vende en cada pueblo ni cuánto cabe en cada plaza. Por eso cada cifra lleva una marca: **oficial** si se publica para ese lugar, o **estimada** si se calculó a partir de cifras oficiales más amplias. En la aplicación, el detalle de cada lugar explica su caso.

## Qué es oficial

| Dato | Fuente |
| --- | --- |
| Municipios, códigos y coordenadas | [DANE, Divipola](https://www.datos.gov.co/resource/gdxc-w37w.json) |
| Centros poblados | [DANE, Divipola](https://www.datos.gov.co/resource/xaxy-8nri.json) |
| Población de 2026: 53.399.171 habitantes | [DANE, proyecciones municipales](https://www.dane.gov.co/files/censo2018/proyecciones-de-poblacion/Municipal/PPED-AreaMun-2018-2042_VP.xlsx) |
| Producción de 2023 por departamento: 197.835 t | [Ministerio de Agricultura, cadena de la acuicultura](https://www.minagricultura.gov.co/fileadmin/Cadenas_Pecuarias__Pesqueras_y_Acuicolas/3.Indicadores_del_Sector_Pecuario__Pesquero_y_Acuicola/Acuicultura/BULLETS_ACUICULTURA_IV_TRIMESTRE_2023.pdf) |
| Producción de 2021 por municipio en Huila, Tolima y Córdoba | [AUNAP](https://intranet.aunap.gov.co/wp-content/uploads/2025/10/Produccion-de-Acuicultura-en-los-departamentos-de-Cordoba-Huila-y-Tolima.pdf) |
| Granjas por municipio: 19.782 en 455 municipios | [AUNAP, inventario](https://intranet.aunap.gov.co/wp-content/uploads/2025/10/Balance-general-del-inventario-de-unidades-de-produccion-de-acuicultura.pdf) |
| Precios mayoristas de 2026 | [DANE, SIPSA](https://www.dane.gov.co/files/operaciones/SIPSA/anex-SIPSA-SerieHistoricaMayorista-2026.xlsx) |
| Pescado que llega a las centrales: 70.294 t en doce meses | [DANE, SIPSA](https://www.dane.gov.co/files/operaciones/SIPSA/anex-Microdato-abastecimiento-2026.xlsx) |
| Plantas con certificado HACCP vigente | [INVIMA](https://www.datos.gov.co/resource/rbvn-xj2w.json) |
| Precio de despachos de pescado, en pesos de 2015 | [Ministerio de Transporte, RNDC](https://www.datos.gov.co/resource/vn9u-yhwq.json) |
| Alza de los costos de transporte hasta noviembre de 2026 | [DANE, ICTC](https://www.dane.gov.co/files/operaciones/ICTC/anex-ICTC-Indices-nov2026.xlsx) |

Las vías y las tiendas son datos abiertos, no oficiales: [Overture Maps](https://overturemaps.org), que reúne [OpenStreetMap](https://www.openstreetmap.org/copyright) y otras fuentes.

## Qué se estimó y cómo

- **Cosecha de cada municipio.** En Huila, Tolima y Córdoba se usó la producción municipal de 2021, llevada al total departamental de 2023. En los demás, el total del departamento se repartió con lo que el SIPSA registra desde cada municipio y con el número de granjas de la AUNAP. Donde no hay granjas registradas, con la población rural. Antes se restó lo exportado en 2023: 15.464 t de tilapia y 1.771 t de trucha.
- **Pedido de cada municipio.** Población por 3,465 kg al año, que es la producción que se queda en el país dividida entre los habitantes de 2023. No refleja que en unas regiones se come más pescado que en otras.
- **Precio de venta.** El promedio nacional de tilapia, cachama y trucha de 2026 (12.316 COP por kg), ajustado con los precios de la central más cercana por carretera.
- **Precio al productor.** El 67 % del mayorista. Sale de comparar los 8.050 COP por kg que Fedeacua informó para Huila en 2022 con el precio mayorista de entonces.
- **Cupo de los acopios.** En las centrales con datos, el volumen que solo superan en uno de cada veinte días. Si no alcanza para el consumo del departamento, y en las plazas y plantas, se estimó con el consumo o la cosecha de su zona.
- **Pedidos dentro de un municipio.** Se repartieron entre las tiendas conocidas (una cadena pesa 4, una pescadería 3 y un supermercado de barrio 1) y el 25 % entre los centros poblados. Las ventas de cada tienda no son públicas.
- **Fletes.** Se ajustó una recta a 986 despachos de pescado de 2015 y se llevó a precios de noviembre de 2026: 456.000 COP por viaje y 1.660 por km recorrido para un camión de 8,2 t, y 246.000 más 1.250 por km para un furgón de 2,5 t. El recorrido cuenta ida y regreso.
- **Distancias.** Entre municipios, el camino más rápido por la red vial. Dentro de un municipio, el más rápido por 405.000 km de calles y caminos, respetando el sentido de cada una. Cuando se abre un departamento o el país, el trayecto entre una plaza y la cabecera de su municipio se estima como 1,35 veces la línea recta. No se cuentan el tráfico, los cierres ni las restricciones de carga. En cinco trayectos largos comprobados, la diferencia con la distancia conocida fue de entre 1 % y 14 %.

## Qué es un supuesto

Estos valores no salen de una fuente para Colombia. Cámbialos en Datos, Costos y ritmo, si tienes los tuyos:

- Merma de 12 % al limpiar el pescado, 0,4 % por cada 100 km y 3 % por noche guardado.
- Costo de operar un acopio (50.000 COP por tonelada de cupo) y de guardar producto (120.000 COP por tonelada).
- Multa de 3.000 COP por cada kg que falte.
- Calidad con la que sale el producto de cada tipo de acopio.
- Recargo donde no llega la carretera: por río 200 COP por kg más 8 por km, por mar 2.000 y por avión 3.500.
- CO₂ por km: 0,72 kg el camión y 0,42 kg el furgón.
- Cuánto cambian los pedidos y la cosecha entre días de la semana.

## Cómo actualizarlos

Los pasos están en [`datos/`](../datos/LEEME.md).
