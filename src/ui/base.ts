import '@maplibre/maplibre-gl-leaflet'
import L from 'leaflet'
import { setWorkerCount, setWorkerUrl, type Map as MapaGL, type StyleSpecification } from 'maplibre-gl'
import urlObrero from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

// Mapa de calles con los colores de la aplicación. Se carga solo al acercarse.
// Las teselas son de OpenFreeMap: gratis, sin clave y con datos de OpenStreetMap.

setWorkerUrl(urlObrero)
setWorkerCount(Math.min(2, navigator.hardwareConcurrency || 1))

const COLORES = {
  claro: {
    tierra: '#f0f3ec', bosque: '#d3e5cd', pasto: '#e2edd8', cultivo: '#e9efdc', arena: '#f1ead4', parque: '#c5e2ba', agua: '#a3d1de', rio: '#8fc4d4',
    ciudad: '#e7e9e4', industria: '#e3e2e6', servicio: '#f0e4e0', casa: '#dadfd8', casaBorde: '#c9d0c7',
    troncal: '#ffcf70', troncalBorde: '#d9973a', principal: '#ffe9ad', principalBorde: '#dcb765', calle: '#ffffff', calleBorde: '#ccd5cd', camino: '#b9a98b', tren: '#a9b1ab',
    limite: '#7f958a', texto: '#22382f', texto2: '#51665d', textoAgua: '#2f7388', halo: '#fbfdfa',
  },
  oscuro: {
    tierra: '#14251f', bosque: '#173226', pasto: '#172c22', cultivo: '#192c22', arena: '#2a2c20', parque: '#1b3d2a', agua: '#1d4351', rio: '#25505f',
    ciudad: '#1a2b26', industria: '#1f2a2b', servicio: '#2b2927', casa: '#22362f', casaBorde: '#2c443b',
    troncal: '#a87626', troncalBorde: '#4a3a1c', principal: '#6f6136', principalBorde: '#332f1f', calle: '#365046', calleBorde: '#182a24', camino: '#5d5745', tren: '#4d5f57',
    limite: '#5f8074', texto: '#e3eee8', texto2: '#a9beb5', textoAgua: '#8cc6d8', halo: '#10201b',
  },
}
type Tema = keyof typeof COLORES
type Capa = StyleSpecification['layers'][number]

/** Lugares de interés que se dibujan, con su color y un dibujo de 24 × 24. */
const SITIOS: Record<string, { color: string; clases: string[]; trazo: string }> = {
  salud: { color: '#c8423a', clases: ['hospital', 'pharmacy', 'doctors', 'dentist', 'clinic'], trazo: 'M12 6v12M6 12h12' },
  estudio: { color: '#8a5a2b', clases: ['school', 'college', 'university', 'library', 'kindergarten'], trazo: 'M4 10l8-4 8 4-8 4zM8 12v4c2 2 6 2 8 0v-4' },
  compra: { color: '#2f6fb0', clases: ['shop', 'grocery', 'clothing_store', 'hardware', 'mall', 'bakery', 'butcher', 'supermarket', 'alcohol_shop'], trazo: 'M6 9h12l-1 9H7zM9 9a3 3 0 016 0' },
  comida: { color: '#c96a16', clases: ['restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'ice_cream'], trazo: 'M8 6v5M8 11v7M6 6v3a2 2 0 004 0V6M16 18V6c-2 1-3 4-2 7h2' },
  verde: { color: '#2e8b4a', clases: ['park', 'garden', 'zoo', 'playground', 'pitch', 'stadium', 'sports_centre', 'golf'], trazo: 'M12 18v-5M12 6l5 7H7z' },
  viaje: { color: '#5a6b86', clases: ['bus', 'railway', 'airport', 'ferry_terminal', 'harbor', 'fuel', 'parking'], trazo: 'M7 7h10v9H7zM7 12h10M9 16v2M15 16v2' },
  cultura: { color: '#7a5aa6', clases: ['museum', 'theatre', 'monument', 'attraction', 'castle', 'art_gallery', 'place_of_worship', 'cemetery', 'cinema'], trazo: 'M12 6l6 4H6zM8 10v6M12 10v6M16 10v6M6 18h12' },
  servicio: { color: '#4f6f74', clases: ['bank', 'atm', 'post', 'police', 'fire_station', 'town_hall', 'lodging', 'office', 'embassy'], trazo: 'M7 18V7h10v11M10 10h1M13 10h1M10 14h1M13 14h1' },
}

const REGULAR = ['Overpass Variable']
// El primer nombre no existe como letra: solo le dice al mapa qué grosor usar.
const GRUESA = ['Overpass Semibold', 'Overpass Variable']
const CLASES_VIA = {
  troncal: ['motorway', 'trunk'],
  principal: ['primary', 'secondary'],
  terciaria: ['tertiary'],
  calle: ['minor', 'busway'],
  servicio: ['service'],
  camino: ['track', 'path'],
}

/** Ancho que crece con el acercamiento: pares de nivel y píxeles. */
const ancho = (...pares: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...pares] as unknown as number
const suave = (...pares: number[]) => ['interpolate', ['linear'], ['zoom'], ...pares] as unknown as number
const en = (campo: string, valores: string[]) => ['match', ['get', campo], valores, true, false]
const nombre = ['coalesce', ['get', 'name:es'], ['get', 'name']] as unknown as string

export function estilo(tema: Tema, propios: string[]): StyleSpecification {
  const c = COLORES[tema]
  const relleno = (id: string, capa: string, color: string, filtro?: unknown, mas: object = {}) =>
    ({ id, type: 'fill', source: 'mapa', 'source-layer': capa, ...(filtro ? { filter: filtro } : {}), paint: { 'fill-color': color, ...mas } }) as unknown as Capa
  const via = (id: string, clases: string[], color: string, w: number, desde: number, mas: object = {}, filtro: unknown[] = []) =>
    ({
      id, type: 'line', source: 'mapa', 'source-layer': 'transportation', minzoom: desde,
      filter: ['all', en('class', clases), ...filtro],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': w, ...mas },
    }) as unknown as Capa
  const vias = Object.entries({
    camino: [c.camino, null, 13, null, ancho(13, 0.6, 18, 3)],
    servicio: [c.calle, c.calleBorde, 14, ancho(14, 1, 17, 6, 19, 14), ancho(14, 0.5, 17, 4.5, 19, 12)],
    calle: [c.calle, c.calleBorde, 11.5, ancho(12, 0.6, 14, 2.4, 17, 13, 19, 30), ancho(12, 0.2, 14, 1.5, 17, 11, 19, 27)],
    terciaria: [c.calle, c.calleBorde, 10, ancho(10, 1, 13, 3, 17, 17, 19, 38), ancho(10, 0.6, 13, 2, 17, 14.5, 19, 34)],
    principal: [c.principal, c.principalBorde, 7, ancho(7, 1, 11, 2.6, 14, 6, 17, 21, 19, 46), ancho(7, 0.5, 11, 1.5, 14, 4.4, 17, 18, 19, 42)],
    troncal: [c.troncal, c.troncalBorde, 5, ancho(6, 1.4, 11, 3.6, 14, 8, 17, 24, 19, 50), ancho(6, 0.8, 11, 2.2, 14, 6, 17, 21, 19, 46)],
  } as Record<keyof typeof CLASES_VIA, [string, string | null, number, number | null, number]>) as [keyof typeof CLASES_VIA, [string, string | null, number, number | null, number]][]
  const texto = (color: string, halo = 1.6) => ({ 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': halo })
  const lugar = (id: string, clases: string[], letra: string[], tamano: number, color: string, desde: number, hasta = 24, mas: object = {}) =>
    ({
      id, type: 'symbol', source: 'mapa', 'source-layer': 'place', minzoom: desde, maxzoom: hasta,
      filter: ['all', en('class', clases), ['!', ['in', ['get', 'name'], ['literal', propios]]]],
      layout: { 'text-field': nombre, 'text-font': letra, 'text-size': tamano, 'text-max-width': 8, 'symbol-sort-key': ['get', 'rank'], ...mas },
      paint: texto(color),
    }) as unknown as Capa
  const icono = ['match', ['get', 'class'], ...Object.entries(SITIOS).flatMap(([k, s]) => [s.clases, `sitio-${k}`]), ''] as unknown as string
  const conIcono = Object.values(SITIOS).flatMap((s) => s.clases)

  return {
    version: 8,
    // Sin «glyphs», las letras salen de las que ya tiene la página.
    sources: { mapa: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      // Al comienzo se transparenta para que el relieve no desaparezca de golpe.
      { id: 'tierra', type: 'background', paint: { 'background-color': c.tierra, 'background-opacity': suave(7.5, 0, 9, 0.75, 10.5, 1) } },
      relleno('suelo', 'landcover', ['match', ['get', 'class'], 'wood', c.bosque, 'grass', c.pasto, 'farmland', c.cultivo, 'wetland', c.pasto, 'sand', c.arena, c.tierra] as unknown as string, undefined, { 'fill-opacity': suave(8, 0.3, 10, 0.9) }),
      relleno('uso', 'landuse', ['match', ['get', 'class'], ['school', 'university', 'college', 'hospital', 'kindergarten', 'library'], c.servicio, ['industrial', 'commercial', 'retail', 'railway', 'military', 'garages'], c.industria, ['cemetery', 'pitch', 'stadium', 'playground', 'zoo', 'track', 'theme_park'], c.parque, ['residential', 'suburb', 'quarter', 'neighbourhood'], c.ciudad, c.tierra] as unknown as string),
      relleno('parque', 'park', c.parque, undefined, { 'fill-opacity': suave(8, 0.35, 12, 0.5) }),
      { id: 'rio', type: 'line', source: 'mapa', 'source-layer': 'waterway', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.rio, 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 8, ['match', ['get', 'class'], 'river', 1.2, 0.2], 14, ['match', ['get', 'class'], 'river', 4, 1.2], 19, ['match', ['get', 'class'], 'river', 14, 5]] } },
      relleno('agua', 'water', c.agua, ['!=', ['get', 'brunnel'], 'tunnel']),
      relleno('pista', 'aeroway', c.industria, ['==', ['geometry-type'], 'Polygon']),
      { id: 'pista-linea', type: 'line', source: 'mapa', 'source-layer': 'aeroway', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': c.calleBorde, 'line-width': ancho(11, 1.5, 17, 30) } },
      { id: 'casa', type: 'fill', source: 'mapa', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': c.casa, 'fill-outline-color': c.casaBorde, 'fill-opacity': suave(14, 0, 15, 1) } },
      via('tunel', [...CLASES_VIA.troncal, ...CLASES_VIA.principal, ...CLASES_VIA.terciaria], c.calleBorde, ancho(11, 1.5, 17, 16), 10, { 'line-dasharray': [1.5, 1.5] }, [['==', ['get', 'brunnel'], 'tunnel']]),
      ...vias.flatMap(([k, [, borde, desde, wb]]) => (borde ? [via(`${k}-borde`, CLASES_VIA[k], borde, wb!, desde, {}, [['!=', ['get', 'brunnel'], 'tunnel']])] : [])),
      ...vias.map(([k, [color, , desde, , w]]) => via(k, CLASES_VIA[k], color, w, desde, k === 'camino' ? { 'line-dasharray': [2.5, 1.8] } : {}, [['!=', ['get', 'brunnel'], 'tunnel']])),
      via('tren', ['rail', 'transit'], c.tren, ancho(11, 0.8, 17, 3), 11, { 'line-dasharray': [4, 2] }),
      { id: 'limite', type: 'line', source: 'mapa', 'source-layer': 'boundary', filter: ['all', ['<=', ['coalesce', ['get', 'admin_level'], 9], 4], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': c.limite, 'line-width': ['match', ['get', 'admin_level'], 2, 2, 1.1], 'line-dasharray': [5, 3] } },
      { id: 'rio-nombre', type: 'symbol', source: 'mapa', 'source-layer': 'waterway', minzoom: 11, layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': nombre, 'text-font': ['Overpass Italic', 'Overpass Variable'], 'text-size': suave(11, 11, 16, 14), 'text-letter-spacing': 0.06 }, paint: texto(c.textoAgua) },
      { id: 'agua-nombre', type: 'symbol', source: 'mapa', 'source-layer': 'water_name', layout: { 'text-field': nombre, 'text-font': ['Overpass Italic', 'Overpass Variable'], 'text-size': 13, 'text-max-width': 7 }, paint: texto(c.textoAgua) },
      { id: 'numero', type: 'symbol', source: 'mapa', 'source-layer': 'housenumber', minzoom: 17.5, layout: { 'text-field': ['get', 'housenumber'], 'text-font': REGULAR, 'text-size': 11 }, paint: texto(c.texto2, 1.2) },
      { id: 'calle-nombre', type: 'symbol', source: 'mapa', 'source-layer': 'transportation_name', minzoom: 12, filter: ['all', ['has', 'name'], ['step', ['zoom'], en('class', [...CLASES_VIA.troncal, ...CLASES_VIA.principal]), 13.5, en('class', [...CLASES_VIA.troncal, ...CLASES_VIA.principal, ...CLASES_VIA.terciaria]), 14.5, ['!=', ['get', 'class'], 'path'], 17, true]], layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': nombre, 'text-font': REGULAR, 'text-size': suave(12, 11, 16, 13, 19, 16), 'text-max-angle': 35 }, paint: texto(c.texto2) },
      { id: 'ruta-numero', type: 'symbol', source: 'mapa', 'source-layer': 'transportation_name', minzoom: 8, filter: ['all', ['has', 'ref'], en('class', [...CLASES_VIA.troncal, 'primary'])], layout: { 'symbol-placement': 'line', 'symbol-spacing': 480, 'text-field': ['slice', ['get', 'ref'], 0, 6], 'text-font': GRUESA, 'text-size': 11, 'text-offset': [0, -1.9], 'text-rotation-alignment': 'viewport', 'icon-image': 'escudo', 'icon-text-fit': 'both', 'icon-text-fit-padding': [3, 5, 1, 5], 'icon-rotation-alignment': 'viewport' }, paint: { 'text-color': '#ffffff' } },
      { id: 'sitio', type: 'symbol', source: 'mapa', 'source-layer': 'poi', minzoom: 14.5, filter: ['all', en('class', conIcono), ['step', ['zoom'], ['!=', ['get', 'class'], 'bus'], 17, true], ['step', ['zoom'], ['<=', ['get', 'rank'], 6], 15.5, ['<=', ['get', 'rank'], 14], 16.5, ['<=', ['get', 'rank'], 30], 17.5, true]], layout: { 'icon-image': icono, 'text-field': nombre, 'text-font': REGULAR, 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 0.95], 'text-max-width': 8, 'text-optional': true, 'symbol-sort-key': ['get', 'rank'] }, paint: texto(c.texto2) },
      { id: 'aeropuerto', type: 'symbol', source: 'mapa', 'source-layer': 'aerodrome_label', minzoom: 10, filter: ['step', ['zoom'], ['has', 'iata'], 13, true], layout: { 'icon-image': 'sitio-viaje', 'text-field': nombre, 'text-font': REGULAR, 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 0.95], 'text-max-width': 9 }, paint: texto(c.texto2) },
      { id: 'cumbre', type: 'symbol', source: 'mapa', 'source-layer': 'mountain_peak', minzoom: 12, layout: { 'text-field': ['concat', '▲ ', nombre], 'text-font': REGULAR, 'text-size': 11, 'text-max-width': 8 }, paint: texto(c.texto2) },
      lugar('barrio', ['neighbourhood', 'quarter', 'suburb', 'isolated_dwelling'], REGULAR, suave(12, 11, 16, 14), c.texto2, 12.5, 17.5),
      lugar('vereda', ['hamlet', 'village'], REGULAR, suave(10, 11, 15, 15), c.texto2, 10),
      lugar('pueblo', ['town'], GRUESA, suave(8, 12, 14, 18), c.texto, 8, 16),
      lugar('ciudad', ['city'], GRUESA, suave(7, 14, 13, 23), c.texto, 6, 15),
    ],
  } as unknown as StyleSpecification
}

/** Círculo de color con un dibujo blanco, como los alfileres de un mapa de calles. */
function dibujarSitio(color: string, trazo: string, halo: string): ImageData {
  const lado = 40
  const g = new OffscreenCanvas(lado, lado).getContext('2d')!
  g.beginPath()
  g.arc(20, 20, 17, 0, 7)
  g.fillStyle = color
  g.fill()
  g.lineWidth = 3
  g.strokeStyle = halo
  g.stroke()
  g.translate(5, 5)
  g.scale(1.25, 1.25)
  g.lineWidth = 1.8
  g.lineCap = g.lineJoin = 'round'
  g.strokeStyle = '#fff'
  g.stroke(new Path2D(trazo))
  return g.getImageData(0, 0, lado, lado)
}
/** Letrero verde de carretera para los números de ruta. */
function dibujarEscudo(): ImageData {
  const g = new OffscreenCanvas(40, 32).getContext('2d')!
  g.beginPath()
  g.roundRect(1, 1, 38, 30, 7)
  g.fillStyle = '#0b5d43'
  g.fill()
  g.lineWidth = 2
  g.strokeStyle = '#ffffff'
  g.stroke()
  return g.getImageData(0, 0, 40, 32)
}

/**
 * El complemento de Leaflet reacomoda el mapa en el cuadro siguiente a un acercamiento o un cambio de tamaño.
 * Si en ese instante se cerró el mapa, fallaba: aquí se comprueba antes.
 */
function ajustarAlTerminar(capa: L.MaplibreGL) {
  const c = capa as unknown as { _map: L.Map | null; _glMap: (MapaGL & { _actualCanvas: HTMLElement }) | null; _transitionEnd(): void; _resizeContainer(): void; _zoomEnd(): void }
  c._transitionEnd = () => {
    requestAnimationFrame(() => {
      const [mapa, gl] = [c._map, c._glMap]
      if (!mapa || !gl) return
      const { lat, lng } = mapa.getCenter()
      c._resizeContainer()
      L.DomUtil.setTransform(gl._actualCanvas, mapa.latLngToContainerPoint(mapa.getBounds().getNorthWest()), 1)
      gl.once('moveend', () => c._zoomEnd())
      gl.jumpTo({ center: [lng, lat], zoom: mapa.getZoom() - 1 })
    })
  }
}

/** `lista` se llama cuando ya se ve. Si el equipo no puede dibujarlo devuelve `undefined` y queda el relieve. */
export function crearBase(tema: Tema, propios: string[], lista: () => void): L.Layer | undefined {
  if (!new OffscreenCanvas(1, 1).getContext('webgl2')) return undefined
  const capa = L.maplibreGL({
    style: estilo(tema, propios),
    attributionControl: { customAttribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://openmaptiles.org">OpenMapTiles</a>' },
    maxTileCacheSize: 60,
    fadeDuration: 150,
    pixelRatio: Math.min(2, devicePixelRatio || 1),
  })
  ajustarAlTerminar(capa)
  capa.on('add', () => {
    const m = capa.getMaplibreMap()
    m.on('styledata', () => {
      if (m.hasImage('escudo')) return
      const halo = COLORES[tema].halo
      for (const [k, s] of Object.entries(SITIOS)) m.addImage(`sitio-${k}`, dibujarSitio(s.color, s.trazo, halo), { pixelRatio: 2 })
      m.addImage('escudo', dibujarEscudo(), { pixelRatio: 2, stretchX: [[10, 30]], stretchY: [[10, 22]], content: [8, 6, 32, 26] })
    })
    // Sin conexión no llega ninguna tesela: sigue el dibujo propio.
    m.on('error', () => {})
    let avisado = false
    m.on('sourcedata', (e) => {
      if (avisado || !e.tile || !m.areTilesLoaded()) return
      avisado = true
      m.once('render', lista)
    })
  })
  return capa
}
