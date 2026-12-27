import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState } from 'preact/hooks'
import geografia from '../datos/geografia.json'
import { cambiar, crearNodo, editarNodo, seleccionar, usar, type Calculado } from '../estado/almacen'
import type { Nodo } from '../motor/tipos'
import { corto, dinero, plural, toneladas, TIPO } from './formato'
import { Icono, Marca } from './Icono'

const LIMITES_RELIEVE = L.latLngBounds([2.199472, -76.599426], [6.399919, -70.900269])
const relieve = (tema: string) => `${import.meta.env.BASE_URL}relieve-${tema}.webp`

interface Trazo {
  id: string
  de: Nodo
  a: Nodo
  t: number
  viajes: number
  costo: number
  recogida: boolean
}
interface Escena {
  nodos: Nodo[]
  trazos: Trazo[]
  carga: Map<string, number>
  foco: Set<string> | null
  sel: string | null
}
type Punto = { x: number; y: number }

/** Arco suave entre dos puntos, siempre hacia el mismo lado del sentido de viaje. */
function control(a: Punto, b: Punto): Punto {
  const k = 0.16
  return { x: (a.x + b.x) / 2 + (b.y - a.y) * k, y: (a.y + b.y) / 2 - (b.x - a.x) * k }
}
const enCurva = (a: Punto, c: Punto, b: Punto, t: number): Punto => {
  const u = 1 - t
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y }
}
/** Los nombres se pintan con toda la nitidez; líneas y peces, con menos, para ahorrar memoria. */
const nitidez = (texto: boolean) => Math.min(texto ? 2 : 1.5, devicePixelRatio || 1)
const LADO_PEZ = 20
const PEZ = new Path2D('M-7-3.500Q-4.500 0-7 3.500L-3.200 1.300Q2 4.500 7 0Q2-4.500-3.200-1.300z')

/**
 * Capa propia con tres lienzos apilados: rutas, peces y lugares. Rutas y lugares
 * solo se pintan cuando algo cambia; los peces se detienen si nadie los ve.
 */
class CapaRed {
  private vias = document.createElement('canvas')
  private vivo = document.createElement('canvas')
  private lugares = document.createElement('canvas')
  private pedido = 0
  private origen = L.point(0, 0)
  private marco = 0
  private ultimo = 0
  private curvas: { trazo: Trazo; a: Punto; b: Punto; c: Punto; largo: number }[] = []
  private pos = new Map<string, Punto>()
  private escena: Escena = { nodos: [], trazos: [], carga: new Map(), foco: null, sel: null }
  private colores: Record<string, string> = {}
  private estampas: HTMLCanvasElement[] = []
  private huellas: Punto[] = []
  animar = true

  constructor(private mapa: L.Map) {
    for (const c of [this.vias, this.vivo, this.lugares]) {
      c.className = 'lienzo leaflet-zoom-animated'
      mapa.getPanes().overlayPane.append(c)
    }
    mapa.on('move moveend resize', this.pintarPronto)
    mapa.on('zoomanim', this.alAcercar)
    document.addEventListener('visibilitychange', this.arrancar)
    this.leerColores()
  }
  quitar() {
    cancelAnimationFrame(this.marco)
    cancelAnimationFrame(this.pedido)
    this.mapa.off('move moveend resize', this.pintarPronto)
    this.mapa.off('zoomanim', this.alAcercar)
    document.removeEventListener('visibilitychange', this.arrancar)
  }
  leerColores() {
    const e = getComputedStyle(document.documentElement)
    for (const k of ['estacion', 'acopio', 'mercado', 'tinta', 'tinta-2', 'superficie', 'agua', 'limite', 'alerta']) {
      this.colores[k] = e.getPropertyValue(`--${k}`).trim()
    }
    this.estampas = [this.estampa(this.colores.estacion), this.estampa(this.colores.mercado)]
  }
  mostrar(e: Escena) {
    this.escena = e
    this.pintar()
  }

  private alAcercar = (ev: L.LeafletEvent) => {
    const { zoom, center } = ev as L.ZoomAnimEvent
    const escala = this.mapa.getZoomScale(zoom)
    const m = this.mapa as unknown as { _latLngToNewLayerPoint(p: L.LatLng, z: number, c: L.LatLng): L.Point }
    const donde = m._latLngToNewLayerPoint(this.mapa.layerPointToLatLng(this.origen), zoom, center)
    for (const c of [this.vias, this.vivo, this.lugares]) L.DomUtil.setTransform(c, donde, escala)
  }

  private pintarPronto = () => {
    cancelAnimationFrame(this.pedido)
    this.pedido = requestAnimationFrame(this.pintar)
  }

  private preparar(c: HTMLCanvasElement) {
    const { x: w, y: h } = this.mapa.getSize()
    const dpr = nitidez(c === this.lugares)
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
      c.style.width = `${w}px`
      c.style.height = `${h}px`
    }
    L.DomUtil.setTransform(c, this.origen, 1)
    const g = c.getContext('2d')!
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    return g
  }

  private punto = (lat: number, lng: number): Punto => this.mapa.latLngToLayerPoint([lat, lng]).subtract(this.origen)

  pintar = () => {
    const tam = this.mapa.getSize()
    if (!tam.x || !tam.y) return
    this.origen = this.mapa.containerPointToLayerPoint([0, 0]).round()
    let g = this.preparar(this.vias)
    this.preparar(this.vivo)
    const { nodos, trazos, foco, sel, carga } = this.escena
    const col = this.colores
    const zoom = this.mapa.getZoom()
    this.pos = new Map(nodos.map((n) => [n.id, this.punto(n.lat, n.lng)]))

    const lineas = (grupo: number[][][], color: string, ancho: number, raya: number[]) => {
      g.strokeStyle = color
      g.lineWidth = ancho
      g.setLineDash(raya)
      g.beginPath()
      for (const l of grupo) {
        l.forEach(([lat, lng], i) => {
          const p = this.punto(lat, lng)
          if (i) g.lineTo(p.x, p.y)
          else g.moveTo(p.x, p.y)
        })
      }
      g.stroke()
      g.setLineDash([])
    }
    g.lineJoin = g.lineCap = 'round'
    lineas(geografia.limites, col.limite, 1, [5, 4])
    lineas(geografia.rios, col.agua, zoom > 8 ? 2 : 1.3, [])

    // Rutas: el grosor son toneladas; el color, el tramo.
    const mayor = Math.max(1, ...trazos.map((r) => r.t))
    this.curvas = trazos.map((trazo) => {
      const a = this.pos.get(trazo.de.id)!
      const b = this.pos.get(trazo.a.id)!
      return { trazo, a, b, c: control(a, b), largo: Math.hypot(b.x - a.x, b.y - a.y) }
    })
    for (const halo of [true, false]) {
      for (const { trazo, a, b, c } of this.curvas) {
        const apagada = foco && !foco.has(trazo.id)
        const ancho = 1.6 + 6 * Math.sqrt(trazo.t / mayor)
        g.globalAlpha = apagada ? 0.12 : halo ? 0.75 : 1
        g.strokeStyle = halo ? col.superficie : trazo.recogida ? col.estacion : col.mercado
        g.lineWidth = ancho + (halo ? 3 : trazo.id === sel ? 3 : 0)
        g.beginPath()
        g.moveTo(a.x, a.y)
        g.quadraticCurveTo(c.x, c.y, b.x, b.y)
        g.stroke()
      }
    }

    g = this.preparar(this.lugares)
    g.lineJoin = 'round'
    // Lugares: primero los supermercados, para que los acopios queden encima.
    const orden = { mercado: 0, estacion: 1, acopio: 2 }
    const lista = [...nodos].sort((p, q) => orden[p.tipo] - orden[q.tipo])
    for (const n of lista) {
      const p = this.pos.get(n.id)!
      const usado = (carga.get(n.id) ?? 0) > 0.01
      const r = this.radio(n)
      g.globalAlpha = foco && !foco.has(n.id) ? 0.25 : 1
      g.beginPath()
      if (n.tipo === 'estacion') {
        g.moveTo(p.x, p.y - r * 1.15)
        g.lineTo(p.x + r * 1.1, p.y + r * 0.85)
        g.lineTo(p.x - r * 1.1, p.y + r * 0.85)
        g.closePath()
      } else if (n.tipo === 'acopio') g.roundRect(p.x - r, p.y - r, r * 2, r * 2, 2)
      else g.arc(p.x, p.y, r, 0, 7)
      g.lineWidth = n.id === sel ? 7 : 4
      g.strokeStyle = n.id === sel ? col.tinta : col.superficie
      g.stroke()
      g.fillStyle = usado ? col[n.tipo] : col.superficie
      g.fill()
      if (!usado) {
        g.lineWidth = 2
        g.strokeStyle = col[n.tipo]
        g.stroke()
      }
    }

    // Nombres: los que quepan sin pisarse, por orden de importancia.
    const cajas: [number, number, number, number][] = lista
      .filter((n) => n.tipo !== 'mercado')
      .map((n) => {
        const p = this.pos.get(n.id)!
        const r = this.radio(n) + 1
        return [p.x - r, p.y - r, p.x + r, p.y + r]
      })
    g.font = '600 13px "Overpass Variable", sans-serif'
    g.textBaseline = 'middle'
    g.lineWidth = 4
    for (const n of lista.reverse()) {
      if (n.tipo === 'mercado' && zoom < 11) continue
      if (foco && !foco.has(n.id)) continue
      const p = this.pos.get(n.id)!
      const texto = corto(n.nombre)
      const w = g.measureText(texto).width
      const r = this.radio(n)
      const lugares: [number, number][] = [
        [p.x + r + 6, p.y],
        [p.x - r - 6 - w, p.y],
        [p.x - w / 2, p.y - r - 12],
        [p.x - w / 2, p.y + r + 13],
      ]
      const libre = lugares.find(([x, y]) => x > 2 && x + w < tam.x - 2 && !cajas.some((c) => x < c[2] && x + w > c[0] && y - 8 < c[3] && y + 8 > c[1]))
      if (!libre) continue
      const [x, y] = libre
      cajas.push([x, y - 8, x + w, y + 8])
      g.globalAlpha = 1
      g.strokeStyle = col.superficie
      g.strokeText(texto, x, y)
      g.fillStyle = col.tinta
      g.fillText(texto, x, y)
    }
    g.globalAlpha = 1
    this.arrancar()
  }

  private radio(n: Nodo) {
    const z = Math.max(0, Math.min(3, this.mapa.getZoom() - 8))
    return (n.tipo === 'mercado' ? 3.6 : n.tipo === 'acopio' ? 6 : 7) + z
  }

  arrancar = () => {
    cancelAnimationFrame(this.marco)
    if (this.animar && !document.hidden && this.curvas.length) this.marco = requestAnimationFrame(this.nadar)
    else if (!this.animar) this.preparar(this.vivo)
  }

  /** El pez ya dibujado, para copiarlo en lugar de trazarlo en cada imagen. */
  private estampa(color: string) {
    const c = document.createElement('canvas')
    const dpr = nitidez(false)
    c.width = LADO_PEZ * dpr
    c.height = LADO_PEZ * dpr
    const g = c.getContext('2d')!
    g.scale(dpr, dpr)
    g.translate(LADO_PEZ / 2, LADO_PEZ / 2)
    g.lineWidth = 2.5
    g.strokeStyle = color
    g.stroke(PEZ)
    g.fillStyle = this.colores.superficie
    g.fill(PEZ)
    return c
  }

  private nadar = (ahora: number) => {
    this.marco = requestAnimationFrame(this.nadar)
    // 25 imágenes por segundo bastan para un movimiento lento.
    if (ahora - this.ultimo < 38) return
    this.ultimo = ahora
    const g = this.vivo.getContext('2d')!
    const dpr = nitidez(false)
    const { foco } = this.escena
    const medio = LADO_PEZ / 2
    // Solo se borra donde había peces, no todo el lienzo.
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    for (const p of this.huellas) g.clearRect(p.x - medio - 2, p.y - medio - 2, LADO_PEZ + 4, LADO_PEZ + 4)
    this.huellas.length = 0
    for (const { trazo, a, b, c, largo } of this.curvas) {
      if (largo < 26 || (foco && !foco.has(trazo.id))) continue
      const peces = Math.min(4, Math.max(1, Math.round((largo / 80) * Math.sqrt(trazo.t / 15))))
      const base = ahora / (largo * 34)
      for (let i = 0; i < peces; i++) {
        const t = (base + i / peces) % 1
        const p = enCurva(a, c, b, t)
        const q = enCurva(a, c, b, Math.min(1, t + 0.02))
        const giro = Math.atan2(q.y - p.y, q.x - p.x) + Math.sin(ahora / 130 + i * 2) * 0.12
        const [k, l] = [Math.cos(giro) * dpr, Math.sin(giro) * dpr]
        g.setTransform(k, l, -l, k, p.x * dpr, p.y * dpr)
        g.globalAlpha = Math.min(1, t * 8, (1 - t) * 8)
        g.drawImage(trazo.recogida ? this.estampas[0] : this.estampas[1], -medio, -medio, LADO_PEZ, LADO_PEZ)
        this.huellas.push(p)
      }
    }
    g.globalAlpha = 1
  }

  /** Lo que hay bajo el puntero: primero lugares, luego rutas. */
  buscar(ev: L.LeafletMouseEvent): { nodo?: Nodo; trazo?: Trazo } {
    const m = ev.layerPoint.subtract(this.origen)
    let mejor: Nodo | undefined
    let d = 14
    for (const n of this.escena.nodos) {
      const p = this.pos.get(n.id)
      const k = p ? Math.hypot(p.x - m.x, p.y - m.y) - (n.tipo === 'mercado' ? 0 : 3) : 99
      if (k < d) {
        d = k
        mejor = n
      }
    }
    if (mejor) return { nodo: mejor }
    let trazo: Trazo | undefined
    d = 9
    for (const c of this.curvas) {
      for (let i = 0; i <= 24; i++) {
        const p = enCurva(c.a, c.c, c.b, i / 24)
        const k = Math.hypot(p.x - m.x, p.y - m.y)
        if (k < d) {
          d = k
          trazo = c.trazo
        }
      }
    }
    return { trazo }
  }
}

const quieto = matchMedia('(prefers-reduced-motion: reduce)')

export default function Mapa({ c }: { c: Calculado }) {
  const caja = useRef<HTMLDivElement>(null)
  const ref = useRef<{ mapa: L.Map; capa: CapaRed; fondo: L.ImageOverlay; calles: L.TileLayer }>(null)
  const [globo, setGlobo] = useState<{ x: number; y: number; nodo?: Nodo; trazo?: Trazo } | null>(null)
  const [animar, setAnimar] = useState(!quieto.matches)
  const [calles, setCalles] = useState(false)
  const tema = usar((e) => e.tema)
  const sel = usar((e) => e.seleccion)
  const dia = usar((e) => e.dia)
  const colocando = usar((e) => e.colocando)
  const colocandoRef = useRef(colocando)
  colocandoRef.current = colocando
  const { red, plan } = c

  const encuadrar = () => {
    const m = ref.current?.mapa
    if (m && red.nodos.length) {
      m.fitBounds(L.latLngBounds(red.nodos.map((n) => [n.lat, n.lng])), { padding: [34, 34], maxZoom: 12, animate: false })
    }
  }

  useEffect(() => {
    const mapa = L.map(caja.current!, { zoomControl: false, minZoom: 5, maxZoom: 17, zoomSnap: 0.25, maxBoundsViscosity: 0.6 })
    mapa.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>')
    const fondo = L.imageOverlay(relieve(tema), LIMITES_RELIEVE, {
      attribution: 'Relieve: <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>. Ríos: Natural Earth',
    }).addTo(mapa)
    const teselas = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'calles',
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    })
    mapa.setView([4.3, -73.6], 8)
    const capa = new CapaRed(mapa)
    ref.current = { mapa, capa, fondo, calles: teselas }
    encuadrar()

    const mirar = (ev: L.LeafletMouseEvent) => {
      if (colocandoRef.current) return setGlobo(null)
      const h = capa.buscar(ev)
      caja.current!.style.cursor = h.nodo || h.trazo ? 'pointer' : ''
      setGlobo(h.nodo || h.trazo ? { x: ev.containerPoint.x, y: ev.containerPoint.y, ...h } : null)
    }
    mapa.on('mousemove', mirar)
    mapa.on('mouseout movestart', () => setGlobo(null))
    mapa.on('click', (ev) => {
      const col = colocandoRef.current
      const { lat, lng } = ev.latlng
      if (col && 'tipo' in col) return crearNodo(col.tipo, lat, lng)
      if (col) {
        editarNodo(col.mover, { lat: +lat.toFixed(5), lng: +lng.toFixed(5) })
        return cambiar({ colocando: null })
      }
      const h = capa.buscar(ev)
      seleccionar(h.nodo ? { tipo: 'nodo', id: h.nodo.id } : h.trazo ? { tipo: 'ruta', id: h.trazo.id } : null)
    })
    const mide = new ResizeObserver(() => mapa.invalidateSize({ animate: false }))
    mide.observe(caja.current!)
    document.fonts.ready.then(() => ref.current && capa.pintar())
    return () => {
      mide.disconnect()
      capa.quitar()
      ref.current = null
      // Leaflet termina sus transiciones con temporizadores: se espera a que acaben.
      mapa.stop()
      setTimeout(() => mapa.remove(), 400)
    }
  }, [])

  useEffect(() => {
    const r = ref.current!
    r.fondo.setUrl(relieve(tema))
    r.capa.leerColores()
    r.capa.pintar()
  }, [tema])
  useEffect(() => {
    const r = ref.current!
    r.capa.animar = animar
    r.capa.arrancar()
  }, [animar])
  useEffect(() => {
    const r = ref.current!
    if (calles) r.calles.addTo(r.mapa)
    else r.calles.remove()
  }, [calles])

  // Al llegar otra red (importada o compartida) se vuelve a encuadrar.
  const huella = red.nodos.map((n) => n.id).join()
  const primera = useRef(true)
  useEffect(() => {
    if (primera.current) primera.current = false
    else encuadrar()
  }, [huella])

  useEffect(() => {
    const porId = new Map(red.nodos.map((n) => [n.id, n]))
    const carga = new Map<string, number>()
    const trazos: Trazo[] = []
    for (const e of plan.envios) {
      if (e.dia !== dia) continue
      const [d, a] = e.ruta.split('>').map((id) => porId.get(id))
      if (!d || !a) continue
      trazos.push({ id: e.ruta, de: d, a, t: e.sale, viajes: e.viajes, costo: e.costo, recogida: d.tipo === 'estacion' })
      carga.set(d.id, (carga.get(d.id) ?? 0) + e.sale)
      carga.set(a.id, (carga.get(a.id) ?? 0) + e.llega)
    }
    let foco: Set<string> | null = null
    if (sel) {
      // Toda la cadena que pasa por lo seleccionado, hacia atrás y hacia delante.
      foco = new Set(sel.tipo === 'nodo' ? [sel.id] : [sel.id, ...sel.id.split('>')])
      const seguir = (id: string, k: 'de' | 'a') => {
        for (const r of trazos) {
          if (r[k].id !== id) continue
          foco!.add(r.id)
          const otro = r[k === 'de' ? 'a' : 'de'].id
          foco!.add(otro)
          seguir(otro, k)
        }
      }
      const [ini, fin] = sel.tipo === 'nodo' ? [sel.id, sel.id] : sel.id.split('>')
      seguir(ini, 'a')
      seguir(fin, 'de')
    }
    ref.current!.capa.mostrar({ nodos: red.nodos, trazos, carga, foco, sel: sel?.id ?? null })
  }, [red, plan, dia, sel])

  return (
    <div class={`mapa ${colocando ? 'colocando' : ''}`}>
      <div ref={caja} class="mapa-lienzo" role="application" aria-label="Mapa de la red. La vista Datos tiene la misma información en tablas." />
      {colocando && (
        <div class="mapa-aviso" role="status">
          {'tipo' in colocando ? `Toca el mapa donde está ${colocando.tipo === 'estacion' ? 'la estación' : `el ${TIPO[colocando.tipo].toLowerCase()}`}.` : 'Toca el mapa en la nueva ubicación.'}
          <button class="boton" onClick={() => cambiar({ colocando: null })}>Cancelar</button>
        </div>
      )}
      <div class="mapa-botones">
        <button aria-label="Acercar" onClick={() => ref.current!.mapa.zoomIn()}><Icono n="mas" /></button>
        <button aria-label="Alejar" onClick={() => ref.current!.mapa.zoomOut()}><Icono n="menos" /></button>
        <button aria-label="Ver toda la red" title="Ver toda la red" onClick={encuadrar}><Icono n="encuadrar" /></button>
        <button
          aria-label={animar ? 'Detener la animación' : 'Animar el flujo'}
          title={animar ? 'Detener la animación' : 'Animar el flujo'}
          onClick={() => setAnimar(!animar)}
        >
          <Icono n={animar ? 'pausa' : 'seguir'} />
        </button>
      </div>
      <div class="leyenda">
        <span><Marca tipo="estacion" /> Estación</span>
        <span><Marca tipo="acopio" /> Acopio</span>
        <span><Marca tipo="mercado" /> Supermercado</span>
        <label><input type="checkbox" checked={calles} onChange={(e) => setCalles(e.currentTarget.checked)} /> Calles</label>
      </div>
      {globo && (
        <div class="globo" style={{ left: globo.x, top: globo.y }} aria-hidden="true">
          {globo.nodo ? <GloboNodo n={globo.nodo} c={c} dia={dia} /> : globo.trazo && (
            <>
              <strong>{corto(globo.trazo.de.nombre)} a {corto(globo.trazo.a.nombre)}</strong>
              <span>{toneladas(globo.trazo.t)} en {plural(globo.trazo.viajes, 'viaje', 'viajes')}</span>
              <span>{dinero(globo.trazo.costo)} de transporte</span>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function GloboNodo({ n, c, dia }: { n: Nodo; c: Calculado; dia: number }) {
  const hoy = c.plan.envios.filter((e) => e.dia === dia)
  const sale = hoy.filter((e) => e.ruta.startsWith(`${n.id}>`)).reduce((s, e) => s + e.sale, 0)
  const llega = hoy.filter((e) => e.ruta.endsWith(`>${n.id}`)).reduce((s, e) => s + e.llega, 0)
  return (
    <>
      <strong>{n.nombre}</strong>
      {n.tipo === 'estacion' && <span>{sale > 0 ? `Despacha ${toneladas(sale)} de ${toneladas(n.oferta)}` : 'Sin uso en este plan'}</span>}
      {n.tipo === 'acopio' && <span>{llega > 0 ? `Recibe ${toneladas(llega)} de ${toneladas(n.capacidad)}` : 'Cerrado en este plan'}</span>}
      {n.tipo === 'mercado' && <span>Recibe {toneladas(llega)} de {toneladas(n.demanda)}</span>}
    </>
  )
}
