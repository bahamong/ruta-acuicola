# Ruta Acuícola

Planea la distribución del pescado de cultivo en toda Colombia: de qué granja sale, por qué acopio pasa y a qué mercado llega para ganar lo máximo posible. Funciona en el navegador, sin servidor, cuentas ni costos, y tus datos no salen de tu equipo.

**[Abrir la aplicación](https://bahamong.github.io/ruta-acuicola/)**

![Mapa de Colombia con el pescado que va de las granjas a los mercados por las carreteras](docs/plan.webp)

Trae los 1.122 municipios del DANE con su población, producción piscícola, precios mayoristas y vías. Lo que no se publica por municipio está estimado, y cada cifra lo indica. [De dónde salen los datos](docs/datos.md).

## Qué puedes hacer

- **Abrir cualquier zona.** El país, uno o varios departamentos, o un municipio con sus tiendas y centros poblados. `Ctrl+K` busca entre todos.
- **Ver la ruta de verdad.** Cada viaje sigue las carreteras y calles por las que iría un camión, con sus sentidos. Al acercarte aparecen calles, barrios y sitios, y el botón de GPS te lleva a donde estás.
- **Planear un día o una semana.** Con cupo y costo de cada acopio, merma, calidad mínima, multas por faltantes y producto guardado de un día para otro.
- **Probar escenarios.** Cierra el paso por un municipio, cambia pedidos, precios o combustible, y compara hasta cuatro lado a lado.
- **Decidir dónde invertir.** Prueba a ampliar acopios, abrir otros o producir más, y ordena lo que más aporta.
- **Medir riesgos y emisiones.** Qué duele más perder, qué dato mueve más la ganancia y cuánto cuesta contaminar menos.
- **Usar tus datos.** Edita en tablas o en el mapa, importa un CSV, guarda varias redes, comparte un enlace e imprime el informe.
- **Trabajar sin conexión.** Después de la primera visita abre sin internet. El cálculo también, desde la primera vez que se usa.

| Un municipio con sus tiendas | Escenarios lado a lado |
| --- | --- |
| ![Rutas por las calles de Medellín hasta cada supermercado](docs/municipio.webp) | ![Cuatro escenarios comparados](docs/escenario.webp) |

| Cuánto cuesta llegar | En el celular |
| --- | --- |
| ![Tabla de costos de transporte entre acopios y mercados](docs/costos.webp) | <img src="docs/movil.webp" alt="La aplicación en un celular con tema oscuro" width="220"> |

## Cómo calcula

El plan es un problema de programación lineal entera mixta. Lo resuelve [HiGHS](https://highs.dev), escrito en C++ y compilado a WebAssembly, en un proceso aparte que no congela la pantalla.

La red nacional tiene más de 80.000 rutas posibles. El cálculo empieza con las más baratas y agrega otras solo si mejoran el resultado. El esfuerzo se limita por pasos y no por segundos, así que el resultado es el mismo en un equipo rápido o en uno lento. Como referencia, en un computador el país tarda unos 5 segundos y un departamento, menos de uno.

El plan es lo que convendría si alguien coordinara toda la red. No describe cómo se mueve hoy el pescado.

## Liviana a propósito

- La primera visita descarga cerca de 220 kB comprimidos de código y datos, más las letras y el relieve. El mapa de calles se carga solo al acercarse, y las calles para calcular rutas vienen en 217 hojas: se baja la de la zona que miras. La integración continua falla si crece demasiado.
- El plan del país viene calculado. El optimizador (1,4 MB) solo se descarga cuando cambias algo.
- Los procesos de cálculo se cierran tras 15 segundos sin uso para devolver la memoria.

## Desarrollo

Requiere Node 22 o posterior.

```bash
npm install
npm run dev      # servidor local
npm test         # motor, rutas, datos y los 1.122 municipios
npm run build
npm run e2e      # navegador; la primera vez: npx playwright install chromium
```

| Carpeta | Contenido |
| --- | --- |
| `src/motor` | Modelo matemático, vías, escenarios, inversión y análisis. No depende de la interfaz |
| `src/calculo` | Procesos en segundo plano |
| `src/calles` | Rutas por las calles reales, en su propio proceso |
| `src/datos` | Datos del país, CSV, enlaces y validación |
| `src/estado` | Estado, historial y redes guardadas |
| `src/ui`, `src/vistas` | Interfaz en Preact |
| `datos` | [Programas que generan los datos](datos/LEEME.md) desde las fuentes públicas |

Si cambias los datos o el modelo, vuelve a calcular el plan inicial con `npm run plan`.

## Privacidad

Todo se guarda en tu navegador. Al acercarte, el mapa pide las calles de la zona que miras a [OpenFreeMap](https://openfreemap.org), gratis y sin clave; se apaga en la casilla Calles. Tu ubicación solo se lee si tocas el botón, y no se guarda ni se envía. Un enlace compartido lleva dentro tus cambios: quien lo tenga puede verlos.

## Créditos

Datos del [DANE](https://www.dane.gov.co), la [AUNAP](https://www.aunap.gov.co), el [Ministerio de Agricultura](https://www.minagricultura.gov.co), el [Ministerio de Transporte](https://www.mintransporte.gov.co) y el [INVIMA](https://www.invima.gov.co). Vías y tiendas de [Overture Maps](https://overturemaps.org) y [OpenStreetMap](https://www.openstreetmap.org/copyright), relieve de [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), ríos y límites de [Natural Earth](https://www.naturalearthdata.com). Mapa con [Leaflet](https://leafletjs.com) y [MapLibre](https://maplibre.org), calles de [OpenFreeMap](https://openfreemap.org) y [OpenMapTiles](https://openmaptiles.org) y tipografía [Overpass](https://overpassfont.org).

Este proyecto no es oficial ni tiene relación con esas entidades. Código con licencia [MIT](LICENSE); los datos conservan la de su fuente.
