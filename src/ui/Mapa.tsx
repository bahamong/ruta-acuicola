import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState } from 'preact/hooks'
import { cambiar, crearNodo, editarNodo, recordar, seleccionar, usar, type Calculado } from '../estado/almacen'
import type { Nodo, Red, TipoNodo } from '../motor/tipos'
import { trazarTiras } from '../calles/recorrido'
import { cargarFormas, cargarFormasFinas } from '../datos/nacional'
import { hayFormas } from '../motor/formas'
import { extremosDeVia } from '../motor/vias'
import { corto, dinero, municipioDe, toneladas, TIPO, viajes } from './formato'
import { Icono, Marca } from './Icono'
import {
  control, detallar, dibujarFlujos, dibujarFondo, encuadre, fuera, leerColores, lineaDeVia, mundo, nivelDe, partesDe, puntosDe, sumarTramos, tirasDe,
  trazoSuelto, trazosDe, type Caudal, type Colores, type Detalle, type Nivel, type Punto, type Trazo, type Vista,
} from './trazado'
import { useUbicacion } from './ubicacion'

const LIMITES_RELIEVE = L.latLngBounds([-4.899414, -80.200195], [13.202513, -66.000366])
const relieve = (tema: string) => `${import.meta.env.BASE_URL}relieve-${tema}.webp`

interface Escena {
  nodos: Nodo[]
  trazos: Trazo[]
  /** t que pasan por cada lugar. */
  carga: Map<string, number>
  foco: Set<string> | null
  sel: string | null
  /** Vía elegida. */
  via: number | null
  /** Un municipio por dentro: todas sus calles se trazan de una vez. */
  cerca: boolean
}
/** Recorrido de un envío, en el mundo, con la distancia acumulada en cada punto. */
interface Nado {
  trazo: Trazo
  p: number[]
  s: Float64Array
  /** Trechos que se ven ahora, en distancia desde la salida. */
  visibles: [number, number][]
}

/** Los nombres se pintan con toda la nitidez; los peces, con menos, para ahorrar memoria. */
const nitidez = (alta: boolean) => Math.min(alta ? 2 : 1.5, devicePixelRatio || 1)
const LADO_PEZ = 20
const PEZ = new Path2D('M-7-3.500Q-4.500 0-7 3.500L-3.200 1.300Q2 4.500 7 0Q2-4.500-3.200-1.300z')
const MAX_CARDUMENES = 45
const MAX_PECES = 110
const MAX_NOMBRES = 70
/** Desde este acercamiento se busca por qué calles entra cada viaje. */
const ZOOM_CALLES = 9.5
const PX_ENTRE_PECES = 170
/** Los lienzos sobresalen esto por cada lado: al arrastrar se mueven solos y casi nunca hay que repintar. */
const BORDE = 90

const tamano = (n: Nodo) => (n.tipo === 'estacion' ? n.oferta : n.tipo === 'acopio' ? n.capacidad : n.demanda)
const RADIO: Record<TipoNodo, [menor: number, crece: number]> = { mercado: [0.9, 5.6], estacion: [1, 5.6], acopio: [2.8, 4] }

/**
 * Capa propia con tres lienzos apilados: carreteras y flujos, peces, y lugares.
 * Solo se pinta cuando algo cambia; los peces se detienen si nadie los ve.
 */
class CapaRed {
  private vias = document.createElement('canvas')
  private vivo = document.createElement('canvas')
  private lugares = document.createElement('canvas')
  private pedido = 0
  private origen = L.point(0, 0)
  private marco = 0
  private ultimo = 0
  private vista: Vista = { k: 1, ox: 0, oy: 0, w: 0, h: 0 }
  private nivel: Nivel = 0
  private todo: Detalle = { caudales: [], saltos: [], mayor: 1 }
  private enFoco: Detalle | null = null
  /** Con el mapa de calles debajo no se dibujan los ríos ni las vías propias. */
  conBase = false
  private nados: Nado[] = []
  private lista: { n: Nodo; p: Punto; r: number }[] = []
  private escena: Escena = { nodos: [], trazos: [], carga: new Map(), foco: null, sel: null, via: null, cerca: false }
  private colores: Colores = {}
  private estampas: HTMLCanvasElement[] = []
  private huellas: Punto[] = []
  animar = true

  constructor(private mapa: L.Map) {
    for (const c of [this.vias, this.vivo, this.lugares]) {
      c.className = 'lienzo leaflet-zoom-animated'
      mapa.getPanes().overlayPane.append(c)
    }
    mapa.on('moveend resize', this.pintarPronto)
    mapa.on('move', this.alMover)
    mapa.on('moveend', this.alLlegar)
    mapa.on('zoomanim', this.alAcercar)
    document.addEventListener('visibilitychange', this.arrancar)
    this.leerColores()
  }
  quitar() {
    cancelAnimationFrame(this.marco)
    cancelAnimationFrame(this.pedido)
    this.mapa.off('moveend resize', this.pintarPronto)
    this.mapa.off('move', this.alMover)
    this.mapa.off('moveend', this.alLlegar)
    clearTimeout(this.llegada)
    this.mapa.off('zoomanim', this.alAcercar)
    document.removeEventListener('visibilitychange', this.arrancar)
  }
  leerColores() {
    this.colores = leerColores()
    this.estampas = [this.estampa(this.colores.estacion), this.estampa(this.colores.mercado)]
  }

  mostrar(e: Escena) {
    this.escena = e
    this.armar()
    const mayores = { estacion: 0, acopio: 0, mercado: 0 }
    const totales = { estacion: 0, acopio: 0, mercado: 0 }
    for (const n of e.nodos) {
      mayores[n.tipo] = Math.max(mayores[n.tipo], tamano(n))
      totales[n.tipo] += tamano(n)
    }
    // Entre muchos lugares parecidos ninguno se dibuja enorme.
    const crece = (t: TipoNodo) => RADIO[t][1] * Math.min(1, Math.max(0.35, Math.sqrt((8 * mayores[t]) / (totales[t] || 1))))
    const orden = { mercado: 0, estacion: 1, acopio: 2 }
    // En cada tipo, los grandes van debajo para que no tapen a los pequeños.
    this.lista = e.nodos
      .map((n) => ({ n, p: mundo(n.lat, n.lng), r: RADIO[n.tipo][0] + crece(n.tipo) * Math.sqrt(tamano(n) / (mayores[n.tipo] || 1)) }))
      .sort((a, b) => orden[a.n.tipo] - orden[b.n.tipo] || b.r - a.r)
    this.pintar()
    this.alLlegar()
  }

  /** Reparte los envíos por las carreteras con el detalle que pide el acercamiento. */
  private armar() {
    const { trazos, foco } = this.escena
    const nivel = (this.nivel = nivelDe(this.mapa.getZoom()))
    const detalle = (lista: Trazo[]): Detalle => {
      if (nivel) return detallar(lista, nivel)
      const caudales = [...sumarTramos(lista).values()]
      return { caudales, saltos: [], mayor: caudales.reduce((m, c) => Math.max(m, c.recogida, c.entrega), 0.001) }
    }
    this.todo = detalle(trazos)
    this.enFoco = foco && detalle(trazos.filter((r) => foco.has(r.id)))
    this.nados = []
  }

  private llegada: ReturnType<typeof setTimeout> | undefined
  /** Al quedarse quieto el mapa se trae el detalle que falta y se eligen los peces de lo que se ve. */
  private alLlegar = () => {
    clearTimeout(this.llegada)
    this.llegada = setTimeout(() => {
      const zoom = this.mapa.getZoom()
      const rehacer = () => {
        if (!this.vias.isConnected) return
        this.armar()
        this.pintar()
        this.elegirNados()
      }
      if (zoom >= 7 && !hayFormas()) {
        cargarFormas().then(() => {
          rehacer()
          this.alLlegar()
        }, () => {})
      }
      if (zoom >= 11) this.finas ??= cargarFormasFinas().then(rehacer, () => (this.finas = undefined))
      if (this.nivel && (zoom >= ZOOM_CALLES || this.escena.cerca)) {
        const v = this.vista
        const seVe = ([lat, lng]: [number, number]) => {
          const p = this.aPixel(mundo(lat, lng))
          return p.x > -v.w * 0.3 && p.y > -v.h * 0.3 && p.x < v.w * 1.3 && p.y < v.h * 1.3
        }
        const tiras = this.escena.trazos.flatMap(tirasDe).filter((t) => this.escena.cerca || seVe(t.de) || seVe(t.a))
        trazarTiras(tiras).then((nuevas) => nuevas && rehacer())
      }
      this.elegirNados()
    }, 120)
  }
  private finas: Promise<unknown> | undefined

  private elegirNados() {
    const { trazos, foco } = this.escena
    const v = this.vista
    const seVen = new Set<number | Trazo>()
    for (const c of (this.enFoco ?? this.todo).caudales) if (!fuera(c.linea, v)) seVen.add(c.via ?? c.trazo).add(c.trazo)
    const pasa = (r: Trazo) => seVen.has(r) || r.vias.some((s) => seVen.has(Math.abs(s) - 1)) || (this.nivel > 0 && !r.vias.length && partesDe(r).antes !== undefined)
    this.nados = trazos.filter((r) => (!foco || foco.has(r.id)) && pasa(r)).sort((p, q) => q.t - p.t).slice(0, MAX_CARDUMENES)
      .map((r) => nadoDe(r, this.nivel)).filter((n) => n.p.length > 2)
    this.nados.forEach((n) => this.mirarNado(n))
    this.arrancar()
  }
  /** Los trechos de un recorrido que caen dentro de la vista. */
  private mirarNado(n: Nado) {
    const { k, ox, oy, w, h } = this.vista
    const [x0, y0, x1, y1] = [(-LADO_PEZ - ox) / k, (-LADO_PEZ - oy) / k, (w + LADO_PEZ - ox) / k, (h + LADO_PEZ - oy) / k]
    n.visibles = []
    const { p, s } = n
    for (let i = 1; i < s.length; i++) {
      const [ax, ay, bx, by] = [p[2 * i - 2], p[2 * i - 1], p[2 * i], p[2 * i + 1]]
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue
      const previo = n.visibles.at(-1)
      if (previo && previo[1] === s[i - 1]) previo[1] = s[i]
      else n.visibles.push([s[i - 1], s[i]])
    }
  }

  private alAcercar = (ev: L.LeafletEvent) => {
    const { zoom, center } = ev as L.ZoomAnimEvent
    const escala = this.mapa.getZoomScale(zoom)
    const m = this.mapa as unknown as { _latLngToNewLayerPoint(p: L.LatLng, z: number, c: L.LatLng): L.Point }
    const donde = m._latLngToNewLayerPoint(this.mapa.layerPointToLatLng(this.origen), zoom, center)
    for (const c of [this.vias, this.vivo, this.lugares]) L.DomUtil.setTransform(c, donde, escala)
  }

  private alMover = () => {
    const corrido = this.mapa.containerPointToLayerPoint([-BORDE, -BORDE]).subtract(this.origen)
    if (2 ** this.mapa.getZoom() !== this.vista.k || Math.abs(corrido.x) > BORDE - 10 || Math.abs(corrido.y) > BORDE - 10) this.pintarPronto()
  }
  private pintarPronto = () => {
    cancelAnimationFrame(this.pedido)
    this.pedido = requestAnimationFrame(this.pintar)
  }

  private preparar(c: HTMLCanvasElement) {
    const { w, h } = this.vista
    const dpr = nitidez(c !== this.vivo)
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

  private aPixel = (p: Punto): Punto => ({ x: p.x * this.vista.k + this.vista.ox, y: p.y * this.vista.k + this.vista.oy })
  /** Los lugares crecen al acercarse, más despacio que el mapa. */
  private aumento = () => Math.min(2, Math.max(0.8, 2 ** ((this.mapa.getZoom() - 6) * 0.36)))

  pintar = () => {
    const tam = this.mapa.getSize()
    if (!tam.x || !tam.y) return
    this.origen = this.mapa.containerPointToLayerPoint([-BORDE, -BORDE]).round()
    const zoom = this.mapa.getZoom()
    const o = this.mapa.getPixelOrigin().add(this.origen)
    const v = (this.vista = { k: 2 ** zoom, ox: -o.x, oy: -o.y, w: tam.x + 2 * BORDE, h: tam.y + 2 * BORDE })
    const col = this.colores
    let g = this.preparar(this.vias)
    this.preparar(this.vivo)
    this.huellas.length = 0
    if (nivelDe(zoom) !== this.nivel) this.armar()
    if (!this.conBase) dibujarFondo(g, v, col, false, this.nivel)
    const { foco, sel, carga, via } = this.escena
    const flujo = { mayor: this.todo.mayor, grueso: Math.max(5, Math.min(8, tam.x / 110)), aumento: Math.min(1.25, Math.max(1, 1 + (zoom - 11) * 0.08)) }
    dibujarFlujos(g, v, col, this.todo.caudales, this.todo.saltos, { ...flujo, apagado: !!this.enFoco })
    if (this.enFoco) dibujarFlujos(g, v, col, this.enFoco.caudales, this.enFoco.saltos, flujo)
    if (via !== null) {
      g.strokeStyle = col.tinta
      g.lineWidth = 3
      g.setLineDash([2, 6])
      g.beginPath()
      const lineas = this.nivel ? this.todo.caudales.filter((c) => c.via === via).map((c) => c.linea) : [lineaDeVia(via)]
      for (const { p } of lineas) for (let i = 0; i < p.length; i += 2) g[i ? 'lineTo' : 'moveTo'](p[i] * v.k + v.ox, p[i + 1] * v.k + v.oy)
      g.stroke()
      g.setLineDash([])
    }

    g = this.preparar(this.lugares)
    g.lineJoin = 'round'
    const f = this.aumento()
    const visibles = this.lista
      .map(({ n, p, r }) => ({ n, r: r * f, ...this.aPixel(p) }))
      .filter((q) => q.x > -20 && q.y > -20 && q.x < v.w + 20 && q.y < v.h + 20)
    for (const { n, x, y, r } of visibles) {
      const usado = (carga.get(n.id) ?? 0) > 0
      const elegido = n.id === sel
      g.globalAlpha = foco && !foco.has(n.id) ? 0.2 : 1
      g.beginPath()
      if (n.tipo === 'estacion') {
        g.moveTo(x, y - r * 1.15)
        g.lineTo(x + r * 1.1, y + r * 0.85)
        g.lineTo(x - r * 1.1, y + r * 0.85)
        g.closePath()
      } else if (n.tipo === 'acopio') g.roundRect(x - r, y - r, r * 2, r * 2, Math.min(2, r / 3))
      else g.arc(x, y, r, 0, 7)
      if (r > 2.6 || elegido) {
        g.lineWidth = elegido ? 7 : r > 3.8 ? 2.6 : 1.4
        g.strokeStyle = elegido ? col.tinta : col.superficie
        g.stroke()
      }
      g.fillStyle = usado ? col[n.tipo] : col.superficie
      g.fill()
      if (!usado) {
        g.lineWidth = r > 3 ? 1.8 : 1
        g.strokeStyle = col[n.tipo]
        g.stroke()
      }
    }
    this.nombrar(g, visibles)
    g.globalAlpha = 1
    this.nados.forEach((n) => this.mirarNado(n))
    this.arrancar()
  }

  /** Nombres que caben sin pisarse, por orden de importancia. */
  private nombrar(g: CanvasRenderingContext2D, visibles: { n: Nodo; x: number; y: number; r: number }[]) {
    const { foco, sel } = this.escena
    const zoom = this.mapa.getZoom()
    const col = this.colores
    const cajas = visibles.filter((q) => q.r > 4).map(({ x, y, r }) => [x - r, y - r, x + r, y + r])
    const candidatos = visibles
      .filter((q) => (foco ? foco.has(q.n.id) : q.r > 3.6 || zoom > 9.5))
      .sort((a, b) => Number(b.n.id === sel) - Number(a.n.id === sel) || b.r - a.r)
      .slice(0, MAX_NOMBRES)
    g.font = '600 13px "Overpass Variable", sans-serif'
    g.textBaseline = 'middle'
    g.lineWidth = 4
    g.globalAlpha = 1
    const puestos = new Set<string>()
    const lejos = zoom < 8 && this.lista.length > 300
    for (const { n, x: px, y: py, r } of candidatos) {
      // De lejos orienta más la ciudad que el nombre de su plaza.
      const texto = lejos && n.tipo === 'acopio' && !foco ? n.municipio : corto(n.nombre)
      if (puestos.has(texto)) continue
      const w = g.measureText(texto).width
      const sitios: [number, number][] = [[px + r + 5, py], [px - r - 5 - w, py], [px - w / 2, py - r - 11], [px - w / 2, py + r + 12]]
      const libre = sitios.find(([x, y]) => x > BORDE + 2 && x + w < this.vista.w - BORDE - 2 && !cajas.some((c) => x < c[2] && x + w > c[0] && y - 8 < c[3] && y + 8 > c[1]))
      if (!libre) continue
      const [x, y] = libre
      puestos.add(texto)
      cajas.push([x, y - 8, x + w, y + 8])
      g.strokeStyle = col.superficie
      g.strokeText(texto, x, y)
      g.fillStyle = col.tinta
      g.fillText(texto, x, y)
    }
  }

  arrancar = () => {
    cancelAnimationFrame(this.marco)
    if (this.animar && !document.hidden && this.nados.length) this.marco = requestAnimationFrame(this.nadar)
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
    const medio = LADO_PEZ / 2
    // Solo se borra donde había peces, no todo el lienzo.
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    for (const p of this.huellas) g.clearRect(p.x - medio - 2, p.y - medio - 2, LADO_PEZ + 4, LADO_PEZ + 4)
    this.huellas.length = 0
    const { k, w, h } = this.vista
    let quedan = MAX_PECES
    for (const { trazo, p, s, visibles } of this.nados) {
      const total = s[s.length - 1]
      const largo = total * k
      if (largo < 40) continue
      // En un viaje corto los peces se reparten; en uno largo van a la misma distancia uno de otro.
      const cada = largo / Math.max(1, Math.round(largo / PX_ENTRE_PECES)) / k
      const fase = ((ahora * 0.03) / k) % cada
      for (const [desde, hasta] of visibles) {
        for (let d = Math.ceil((desde - fase) / cada) * cada + fase; d < hasta && quedan > 0; d += cada) {
          if (d < 0) continue
          let [a, b] = [0, s.length - 1]
          while (b - a > 1) {
            const m = (a + b) >> 1
            if (s[m] <= d) a = m
            else b = m
          }
          const u = (d - s[a]) / (s[b] - s[a] || 1)
          const [dx, dy] = [p[2 * b] - p[2 * a], p[2 * b + 1] - p[2 * a + 1]]
          const q = this.aPixel({ x: p[2 * a] + dx * u, y: p[2 * a + 1] + dy * u })
          if (q.x < -medio || q.y < -medio || q.x > w + medio || q.y > h + medio) continue
          const giro = Math.atan2(dy, dx) + Math.sin(ahora / 130 + d * k) * 0.12
          const [c, l] = [Math.cos(giro) * dpr, Math.sin(giro) * dpr]
          g.setTransform(c, l, -l, c, q.x * dpr, q.y * dpr)
          g.globalAlpha = Math.min(1, (d * k) / 24, ((total - d) * k) / 24)
          g.drawImage(trazo.recogida ? this.estampas[0] : this.estampas[1], -medio, -medio, LADO_PEZ, LADO_PEZ)
          this.huellas.push(q)
          quedan--
        }
      }
    }
    g.globalAlpha = 1
  }

  /** Lo que hay bajo el puntero: primero lugares, luego envíos y carreteras. */
  buscar(ev: L.LeafletMouseEvent): { nodo?: Nodo; trazo?: Trazo; tramo?: Caudal } {
    const m = ev.layerPoint.subtract(this.origen)
    const f = this.aumento()
    let mejor: Nodo | undefined
    let d = 9
    // Los últimos se pintan encima: ganan los empates.
    for (const { n, p, r } of this.lista) {
      const q = this.aPixel(p)
      const k = Math.max(0, Math.hypot(q.x - m.x, q.y - m.y) - r * f)
      if (k <= d) {
        d = k
        mejor = n
      }
    }
    if (mejor && d < 5) return { nodo: mejor }
    let trazo: Trazo | undefined
    let l = 9
    const visto = this.enFoco ?? this.todo
    for (const { r, a: p, b: q } of visto.saltos) {
      const [a, b] = [this.aPixel(p), this.aPixel(q)]
      const c = control(a, b)
      for (let i = 1; i < 24; i++) {
        const [t, u] = [i / 24, 1 - i / 24]
        const k = Math.hypot(u * u * a.x + 2 * u * t * c.x + t * t * b.x - m.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y - m.y)
        if (k < l) [l, trazo] = [k, r]
      }
    }
    let tramo: Caudal | undefined
    for (const t of visto.caudales) {
      const { p, x0, y0, x1, y1 } = t.linea
      const { k: z, ox, oy } = this.vista
      if (m.x < x0 * z + ox - l || m.x > x1 * z + ox + l || m.y < y0 * z + oy - l || m.y > y1 * z + oy + l) continue
      for (let i = 0; i + 3 < p.length; i += 2) {
        const [ax, ay, bx, by] = [p[i] * z + ox, p[i + 1] * z + oy, p[i + 2] * z + ox, p[i + 3] * z + oy]
        const [dx, dy] = [bx - ax, by - ay]
        const u = Math.max(0, Math.min(1, ((m.x - ax) * dx + (m.y - ay) * dy) / (dx * dx + dy * dy || 1)))
        const k = Math.hypot(ax + u * dx - m.x, ay + u * dy - m.y)
        if (k < l) [l, tramo] = [k, t]
      }
    }
    // Por una calle con un solo envío se muestra el envío.
    if (tramo && tramo.via === undefined && tramo.envios === 1) return { trazo: tramo.trazo }
    return tramo ? { tramo } : trazo ? { trazo } : mejor ? { nodo: mejor } : {}
  }
}

function nadoDe(trazo: Trazo, nivel: Nivel): Nado {
  const p = puntosDe(trazo, nivel)
  const s = new Float64Array(p.length / 2)
  for (let i = 1; i < s.length; i++) s[i] = s[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1])
  return { trazo, p, s, visibles: [] }
}

/** Nombres que el mapa de calles no repite, porque ya los lleva la red. */
const propios = (red: Red) => [...new Set(red.nodos.flatMap((n) => [n.municipio, corto(n.nombre)]))]

type Hallazgo = ReturnType<CapaRed['buscar']>

const quieto = matchMedia('(prefers-reduced-motion: reduce)')
const CLAVE_CALLES = 'ruta-acuicola-calles'
/** De lejos basta el relieve; desde aquí aparece el mapa con calles y nombres. */
const ZOOM_BASE = 8.5

export default function Mapa({ c }: { c: Calculado }) {
  const caja = useRef<HTMLDivElement>(null)
  const ref = useRef<{ mapa: L.Map; capa: CapaRed; fondo: L.ImageOverlay }>(null)
  const [mapa, setMapa] = useState<L.Map | null>(null)
  const ubicacion = useUbicacion(mapa)
  const [globo, setGlobo] = useState<({ x: number; y: number } & Hallazgo) | null>(null)
  const [animar, setAnimar] = useState(!quieto.matches)
  const [calles, setCalles] = useState(() => recordar.leer(CLAVE_CALLES) !== 'no')
  const tema = usar((e) => e.tema)
  const abierta = usar((e) => e.id)
  const sel = usar((e) => e.seleccion)
  const dia = usar((e) => e.dia)
  const colocando = usar((e) => e.colocando)
  const colocandoRef = useRef(colocando)
  colocandoRef.current = colocando
  const { red, plan } = c

  const encuadrar = (todo = true) => {
    const m = ref.current?.mapa
    if (m && red.nodos.length) {
      // Al abrir un municipio se ve de cerca: sus mercados y los acopios que usa. El botón muestra también las granjas.
      const usa = new Set(plan.acopios.map((u) => u.acopio))
      const cerca = !todo && red.ambito?.tipo === 'municipio' ? red.nodos.filter((n) => n.tipo === 'mercado' || usa.has(n.id)) : red.nodos
      m.fitBounds(L.latLngBounds(encuadre(cerca)), { padding: [18, 18], maxZoom: 13, animate: false })
    }
  }

  /** Lo que se elige fuera del mapa, en una lista o en el buscador, se acerca a la vista. */
  const vista = useRef(sel)
  const tocado = useRef(false)
  const volar = (foco: Set<string> | null) => {
    const puntos = red.nodos.filter((n) => foco?.has(n.id)).map((n) => [n.lat, n.lng] as [number, number])
    if (puntos.length) ref.current!.mapa.flyToBounds(L.latLngBounds(puntos), { padding: [70, 70], maxZoom: 10, duration: 0.7, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches })
  }

  useEffect(() => {
    const mapa = L.map(caja.current!, { zoomControl: false, minZoom: 4.5, maxZoom: 19, zoomSnap: 0.25, maxBoundsViscosity: 0.6 })
    mapa.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>')
    // El relieve va debajo del mapa de calles, que aparece encima al acercarse.
    mapa.createPane('relieve').style.zIndex = '150'
    const fondo = L.imageOverlay(relieve(tema), LIMITES_RELIEVE, {
      pane: 'relieve',
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://overturemaps.org">Overture</a>, <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>, Natural Earth',
    }).addTo(mapa)
    mapa.setView([4.3, -73.6], 8)
    const capa = new CapaRed(mapa)
    ref.current = { mapa, capa, fondo }
    setMapa(mapa)
    // Ampliado, el relieve se vería borroso y oscuro: se aclara al acercarse.
    const aclarar = () => fondo.setOpacity(Math.max(0.35, Math.min(1, 1 - (mapa.getZoom() - 7) * 0.2)))
    mapa.on('zoomend', aclarar)
    encuadrar(false)
    aclarar()

    const mirar = (ev: L.LeafletMouseEvent) => {
      if (colocandoRef.current) return setGlobo(null)
      const h = capa.buscar(ev)
      const hay = h.nodo || h.trazo || h.tramo
      caja.current!.style.cursor = hay ? 'pointer' : ''
      setGlobo(hay ? { x: ev.containerPoint.x, y: ev.containerPoint.y, ...h } : null)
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
      tocado.current = true
      seleccionar(h.nodo ? { tipo: 'nodo', id: h.nodo.id } : h.trazo ? { tipo: 'ruta', id: h.trazo.id } : h.tramo ? (h.tramo.via === undefined ? { tipo: 'ruta', id: h.tramo.trazo.id } : { tipo: 'via', id: String(h.tramo.via) }) : null)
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
    const { mapa, capa } = ref.current!
    if (!calles) return
    let base: L.Layer | undefined
    let baseLista = false
    let vivo = true
    let olvido: ReturnType<typeof setTimeout> | undefined
    const quitar = () => {
      base?.remove()
      base = undefined
      baseLista = false
    }
    const revisar = () => {
      const cerca = mapa.getZoom() >= ZOOM_BASE
      clearTimeout(olvido)
      // De lejos se cierra al rato: el mapa de calles ocupa memoria de la tarjeta gráfica.
      if (!cerca && base) olvido = setTimeout(quitar, 15_000)
      if (cerca && !base) {
        import('./base').then(({ crearBase }) => {
          if (!vivo || base || mapa.getZoom() < ZOOM_BASE) return
          base = crearBase(tema, propios(red), () => {
            baseLista = true
            revisar()
          })?.addTo(mapa)
        }).catch(() => {})
      }
      const con = baseLista && mapa.getZoom() >= ZOOM_BASE + 0.5
      if (con !== capa.conBase) {
        capa.conBase = con
        capa.pintar()
      }
    }
    mapa.on('zoomend', revisar)
    revisar()
    return () => {
      vivo = false
      clearTimeout(olvido)
      mapa.off('zoomend', revisar)
      quitar()
      capa.conBase = false
      capa.pintar()
    }
  }, [calles, tema, abierta])

  // Al abrir otra red se vuelve a encuadrar.
  const primera = useRef(true)
  useEffect(() => {
    if (primera.current) primera.current = false
    else encuadrar(false)
  }, [abierta])

  useEffect(() => {
    const usados = trazosDe(red, plan, dia)
    // Una ruta que el plan no usa también se dibuja al elegirla.
    const aparte = sel?.tipo === 'ruta' && !usados.some((r) => r.id === sel.id) && trazoSuelto(red, sel.id)
    const trazos = aparte ? [...usados, aparte] : usados
    const carga = new Map<string, number>()
    const sumar = (id: string, t: number) => carga.set(id, (carga.get(id) ?? 0) + t)
    for (const r of trazos) {
      sumar(r.de.id, r.t)
      sumar(r.a.id, r.t)
    }
    let foco: Set<string> | null = null
    const via = sel?.tipo === 'via' ? Number(sel.id) : null
    if (via !== null) foco = new Set(trazos.filter((r) => r.vias.some((s) => Math.abs(s) - 1 === via)).flatMap((r) => [r.id, r.de.id, r.a.id]))
    else if (sel) {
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
    ref.current!.capa.mostrar({ nodos: red.nodos, trazos, carga, foco, sel: sel?.id ?? null, via, cerca: red.ambito?.tipo === 'municipio' })
    if (sel && sel !== vista.current && !tocado.current) volar(foco)
    vista.current = sel
    tocado.current = false
  }, [red, plan, dia, sel])

  return (
    <div class={`mapa ${colocando ? 'colocando' : ''}`}>
      <div ref={caja} class="mapa-lienzo" role="application" aria-label="Mapa de la red. La vista Datos tiene la misma información en tablas." />
      {colocando && (
        <div class="mapa-aviso" role="status">
          {'tipo' in colocando ? `Toca el mapa donde está ${colocando.tipo === 'estacion' ? 'la granja' : `el ${TIPO[colocando.tipo].toLowerCase()}`}.` : 'Toca el mapa en la nueva ubicación.'}
          <button class="boton" onClick={() => cambiar({ colocando: null })}>Cancelar</button>
        </div>
      )}
      <div class="mapa-botones">
        <button aria-label="Acercar" onClick={() => ref.current!.mapa.zoomIn()}><Icono n="mas" /></button>
        <button aria-label="Alejar" onClick={() => ref.current!.mapa.zoomOut()}><Icono n="menos" /></button>
        <button aria-label="Ver toda la red" title="Ver toda la red" onClick={() => encuadrar()}><Icono n="encuadrar" /></button>
        <button aria-label="Ir a mi ubicación" title="Ir a mi ubicación" aria-pressed={ubicacion.estado === 'activa'} aria-busy={ubicacion.estado === 'buscando'} onClick={ubicacion.ir}>
          <Icono n="ubicacion" />
        </button>
        <button
          aria-label={animar ? 'Detener la animación' : 'Animar el flujo'}
          title={animar ? 'Detener la animación' : 'Animar el flujo'}
          onClick={() => setAnimar(!animar)}
        >
          <Icono n={animar ? 'pausa' : 'seguir'} />
        </button>
      </div>
      <div class="leyenda">
        <span><Marca tipo="estacion" /> Granja</span>
        <span><Marca tipo="acopio" /> Acopio</span>
        <span><Marca tipo="mercado" /> Mercado</span>
        <label><input type="checkbox" checked={calles} onChange={(e) => {
          setCalles(e.currentTarget.checked)
          recordar.poner(CLAVE_CALLES, e.currentTarget.checked ? 'si' : 'no')
        }} /> Calles</label>
      </div>
      {globo && (
        <div class="globo" style={{ left: globo.x, top: globo.y }} aria-hidden="true">
          {globo.nodo ? <GloboNodo n={globo.nodo} c={c} dia={dia} /> : globo.tramo ? <GloboTramo t={globo.tramo} /> : globo.trazo && (
            <>
              <strong>{corto(globo.trazo.de.nombre)} a {corto(globo.trazo.a.nombre)}</strong>
              <span>{toneladas(globo.trazo.t)} en {viajes(globo.trazo.viajes)}</span>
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
      {n.tipo === 'acopio' && <span>{llega > 0 ? `Recibe ${toneladas(llega)} de ${toneladas(n.capacidad)}` : 'Sin usar en este plan'}</span>}
      {n.tipo === 'mercado' && <span>Recibe {toneladas(llega)} de {toneladas(n.demanda)}</span>}
    </>
  )
}

function GloboTramo({ t }: { t: Caudal }) {
  const titulo = t.via === undefined ? `Por esta calle pasan ${t.envios} envíos` : `Vía ${extremosDeVia(t.via).map(municipioDe).join(' a ')}`
  return (
    <>
      <strong>{titulo}</strong>
      {t.recogida > 0 && <span>{toneladas(t.recogida)} van a los acopios</span>}
      {t.entrega > 0 && <span>{toneladas(t.entrega)} van a los mercados</span>}
    </>
  )
}
