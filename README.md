# Ruta Acuícola

Decide cada día de qué estación sale el pescado, por qué acopio pasa y a qué supermercado llega, para ganar lo máximo posible. Funciona en el navegador: no hay servidor, cuentas ni costos, y tus datos no salen de tu equipo.

**[Abrir la aplicación](https://bahamong.github.io/ruta-acuicola/)**

![Mapa del plan con las rutas desde las estaciones hasta los supermercados](docs/plan.webp)

La red de ejemplo tiene 6 estaciones, 10 acopios y 25 supermercados en Cundinamarca y Meta. Sus cifras son supuestas.

## Qué puedes hacer

- **Planear un día o una semana.** Viajes enteros, merma, capacidad, costo de abrir cada acopio, calidad mínima, multas por faltantes y producto guardado de un día para otro.
- **Probar escenarios.** Cierra vías o lugares, cambia pedidos, cosecha, precios y combustible, y compáralos con el plan actual.
- **Medir los riesgos.** Qué lugar o ruta duele más perder, qué dato mueve más la ganancia y qué pasa en 240 días simulados.
- **Usar tus datos.** Edita en tablas o sobre el mapa, importa un CSV, mide distancias por carretera, deshaz cambios, comparte la red con un enlace e imprime el informe.
- **Trabajar sin conexión.** Después de la primera visita abre sin internet. El cálculo también, desde la primera vez que se usa.

| Un escenario | El análisis | En el celular |
| --- | --- | --- |
| ![Cierre de la vía al Llano](docs/escenario.webp) | ![Análisis de riesgos](docs/analisis.webp) | <img src="docs/movil.webp" alt="La aplicación en un celular con tema oscuro" width="220"> |

## Cómo calcula

El plan es un problema de programación lineal entera mixta. Lo resuelve [HiGHS](https://highs.dev), escrito en C++ y compilado a WebAssembly, en un proceso aparte que no congela la pantalla.

Para responder rápido, el cálculo se detiene a los 1,5 segundos (6 en el plan semanal) y muestra a qué distancia puede estar, como mucho, del mejor plan posible. Los análisis masivos admiten fracciones de viaje, así que muestran tendencias y no cuentas exactas. El modelo completo está explicado en la sección «Cómo funciona» de la aplicación.

## Liviana a propósito

- El código inicial pesa menos de 110 kB comprimidos, y la integración continua falla si pasa de ahí.
- El optimizador (1,4 MB) solo se descarga cuando hace falta calcular.
- Los procesos de cálculo se cierran tras 15 segundos sin uso para devolver la memoria.

## Desarrollo

Requiere Node 22 o posterior.

```bash
npm install
npm run dev      # servidor local
npm test         # motor y datos
npm run build
npm run e2e      # navegador; la primera vez: npx playwright install chromium
```

| Carpeta | Contenido |
| --- | --- |
| `src/motor` | Modelo matemático, cuentas, escenarios y análisis. No depende de la interfaz |
| `src/calculo` | Procesos en segundo plano |
| `src/datos` | Red de ejemplo, CSV, enlaces, validación y distancias |
| `src/estado` | Estado, historial y guardado local |
| `src/ui`, `src/vistas` | Interfaz en Preact |

Si cambias la red de ejemplo o el modelo, regenera el plan inicial con `node scripts/plan-ejemplo.mjs`.

## Privacidad

Todo se guarda en tu navegador. Solo hay dos conexiones externas, y ambas son opcionales: la capa de calles pide imágenes a OpenStreetMap, y «Medir por carretera» envía las coordenadas de tus lugares al servicio público de OSRM. Un enlace compartido contiene la red completa: quien lo tenga puede verla.

## Créditos

Relieve de [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), ríos y límites de [Natural Earth](https://www.naturalearthdata.com), calles de [OpenStreetMap](https://www.openstreetmap.org/copyright), distancias de [OSRM](https://project-osrm.org), mapa con [Leaflet](https://leafletjs.com) y tipografía [Overpass](https://overpassfont.org).

Código con licencia [MIT](LICENSE).
