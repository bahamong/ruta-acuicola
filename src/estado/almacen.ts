import { useEffect, useState } from 'preact/hooks'
import { Cancelado, cancelar, pedirPlan } from '../calculo/cliente'
import { medirCalles } from '../calles/recorrido'
import { cargarDetalle, cargarFormas, cargarPais, cargarPlanPais, catalogo } from '../datos/nacional'
import { validarAmbito, validarEscenarios, validarRed } from '../datos/validar'
import { construirRed, indiceDe, municipioCercano, nombreDepto, type Ambito } from '../motor/catalogo'
import { aplicarEscenario, escenarioVacio, type Escenario } from '../motor/escenarios'
import { rehacerPlan } from '../motor/evaluar'
import { nodoDe } from '../motor/red'
import type { AjusteRuta, Nodo, Parametros, Plan, Red, TipoNodo } from '../motor/tipos'
import { borrarRed, guardarRed, leerRed, listarRedes, type Ficha, type Guardada } from './archivo'

export type Vista = 'plan' | 'escenarios' | 'analisis' | 'datos' | 'modelo' | 'informe'
/** Un lugar, un envío entre dos lugares, o un tramo de carretera con todo lo que pasa por él. */
export type Seleccion = { tipo: 'nodo' | 'ruta' | 'via'; id: string } | null
export interface Calculado {
  /** Red con la que se calculó. Si ya no es la actual, el plan está desactualizado. */
  red: Red
  plan: Plan
}

export interface Estado {
  /** Red abierta. Las zonas con datos reales se llaman "zona:…"; las propias, "red:…". */
  id: string
  nombre: string
  /** Tiene cambios que hay que guardar. Una zona intacta se vuelve a armar desde los datos. */
  cambiada: boolean
  redes: Ficha[]
  abriendo: boolean
  red: Red
  base: Calculado | null
  escenarios: Escenario[]
  /** Escenario que se ve en la vista Escenarios. */
  activo: string | null
  /** Escenarios que se ven lado a lado. */
  comparados: string[] | null
  /** Resultado de cada escenario, con el escenario y la red de los que salió. */
  planes: Record<string, Calculado & { escenario: Escenario; origen: Red }>
  calculando: boolean
  error: string | null
  vista: Vista
  seleccion: Seleccion
  /** Esperando un clic en el mapa para crear o mover un lugar. */
  colocando: { tipo: TipoNodo } | { mover: string } | null
  dia: number
  tema: 'claro' | 'oscuro'
  aviso: { texto: string; deshacer?: boolean } | null
  deshacer: Red[]
  rehacer: Red[]
  panel: 'zonas' | 'buscador' | null
  /** Paso del recorrido de bienvenida. */
  recorrido: number | null
}

const CLAVE_VIEJA = 'ruta-acuicola-1'
const CLAVE_ABIERTA = 'ruta-acuicola-abierta'
const CLAVE_PENDIENTE = 'ruta-acuicola-pendiente'
const CLAVE_TEMA = 'ruta-acuicola-tema'
const CLAVE_RECORRIDO = 'ruta-acuicola-recorrido'
const MAX_HISTORIAL = 40

/** localStorage puede estar bloqueado: entonces todo vale solo para esta visita. */
export const recordar = {
  leer: (k: string) => {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  },
  poner: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v)
    } catch {
      // Sin almacenamiento.
    }
  },
}

const nuevoId = () => `e${Date.now().toString(36)}`
/** Guayabetal: por ahí pasa la única vía directa de Bogotá al Llano. */
const PASO_LLANO = '25335'
const DEPTOS_LLANO = ['11', '25', '50', '85']
export function escenariosIniciales(ambito?: Ambito): Escenario[] {
  const llano = ambito && (ambito.tipo === 'pais' || (ambito.tipo === 'departamentos' && ambito.codigos.some((c) => DEPTOS_LLANO.includes(c))))
  return [
    ...(llano ? [{ ...escenarioVacio(), id: 'e1', nombre: 'Cierre de la vía al Llano', pasosCerrados: [PASO_LLANO] }] : []),
    { ...escenarioVacio(), id: 'e2', nombre: 'Combustible más caro', combustible: 25 },
    { ...escenarioVacio(), id: 'e3', nombre: 'Semana Santa', demanda: 60 },
  ]
}

function leerTema(): Estado['tema'] {
  const t = recordar.leer(CLAVE_TEMA)
  if (t === 'claro' || t === 'oscuro') return t
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
}

const VISTAS: Vista[] = ['plan', 'escenarios', 'analisis', 'datos', 'modelo', 'informe']
export function vistaDeDireccion(): Vista {
  const v = location.hash.replace(/^#\/?/, '')
  return VISTAS.find((x) => x === v) ?? 'plan'
}

let estado: Estado = {
  id: '',
  nombre: '',
  cambiada: false,
  redes: [],
  abriendo: false,
  // `iniciar` pone la red de verdad antes de que se dibuje nada.
  red: { nodos: [], ajustes: [], parametros: {} as Parametros },
  base: null,
  escenarios: [],
  activo: null,
  comparados: null,
  planes: {},
  calculando: false,
  error: null,
  vista: vistaDeDireccion(),
  seleccion: null,
  colocando: null,
  dia: 0,
  tema: leerTema(),
  aviso: null,
  deshacer: [],
  rehacer: [],
  panel: null,
  recorrido: null,
}

const oyentes = new Set<() => void>()
export const obtener = () => estado

export function cambiar(parte: Partial<Estado>) {
  estado = { ...estado, ...parte }
  oyentes.forEach((f) => f())
}

/** Lee una parte del estado y vuelve a dibujar solo cuando esa parte cambia. */
export function usar<T>(elegir: (e: Estado) => T): T {
  const valor = elegir(estado)
  const [, redibujar] = useState(0)
  useEffect(() => {
    let previo = valor
    const mirar = () => {
      const nuevo = elegir(estado)
      if (!Object.is(nuevo, previo)) {
        previo = nuevo
        redibujar((n) => n + 1)
      }
    }
    oyentes.add(mirar)
    mirar()
    return () => void oyentes.delete(mirar)
  })
  return valor
}

// ── Redes ───────────────────────────────────────────────────────────────────
export function idZona(a: Ambito) {
  return a.tipo === 'pais' ? 'zona:pais' : a.tipo === 'municipio' ? `zona:${a.codigo}` : `zona:${a.codigos.toSorted().join('-')}`
}
function ambitoDeId(id: string): Ambito | null {
  if (id === 'zona:pais') return { tipo: 'pais' }
  const m = /^zona:([\d-]+)$/.exec(id)
  if (!m) return null
  const partes = m[1].split('-')
  return validarAmbito(partes[0].length === 5 ? { tipo: 'municipio', codigo: partes[0] } : { tipo: 'departamentos', codigos: partes })
}
export function nombreZona(a: Ambito) {
  const c = catalogo()
  if (a.tipo === 'pais') return 'Colombia'
  if (a.tipo === 'municipio') {
    const i = indiceDe(c, a.codigo)
    return `${c.mun.nombre[i]}, ${nombreDepto(c, i)}`
  }
  const n = a.codigos.map((x) => c.departamentos.find((d) => d[0] === x)![1])
  return n.length > 3 ? `${n[0]} y ${n.length - 1} departamentos más` : new Intl.ListFormat('es').format(n)
}
/** Red de una zona tal como sale de los datos reales. */
export async function redReal(a: Ambito): Promise<Red> {
  const pais = await cargarPais()
  return construirRed(pais, a, a.tipo === 'municipio' ? await cargarDetalle() : undefined)
}

function poner(g: Guardada, cambiada: boolean) {
  recordar.poner(CLAVE_ABIERTA, g.id)
  cambiar({
    id: g.id,
    nombre: g.nombre,
    cambiada,
    red: g.red,
    base: g.plan && { red: g.red, plan: g.plan },
    escenarios: g.escenarios,
    planes: {},
    activo: null,
    comparados: null,
    seleccion: null,
    colocando: null,
    dia: 0,
    deshacer: [],
    rehacer: [],
    abriendo: false,
    error: null,
  })
}

async function zonaIntacta(a: Ambito): Promise<Guardada> {
  // El plan del país viene calculado: la primera visita no espera al optimizador.
  const [red, compacto] = await Promise.all([redReal(a), a.tipo === 'pais' ? cargarPlanPais().catch(() => null) : null])
  return { id: idZona(a), nombre: nombreZona(a), red, escenarios: escenariosIniciales(a), plan: compacto && rehacerPlan(red, compacto) }
}
async function guardadaCon(id: string): Promise<Guardada | null> {
  try {
    const g = await leerRed(id)
    if (!g) return null
    const red = validarRed(g.red)
    return { ...g, red, escenarios: validarEscenarios(g.escenarios, red) }
  } catch {
    // Almacenamiento bloqueado o datos dañados.
    return null
  }
}

/** Abre una zona o una red guardada. Los cambios de la que estaba abierta ya quedaron guardados. */
export async function abrir(donde: Ambito | string) {
  const id = typeof donde === 'string' ? donde : idZona(donde)
  cancelarTodo()
  await guardarYa()
  cambiar({ abriendo: true, panel: null })
  try {
    const previa = await guardadaCon(id)
    const ambito = ambitoDeId(id)
    if (previa) poner(previa, true)
    else if (ambito) poner(await zonaIntacta(ambito), false)
    else throw new Error('Esa red ya no está guardada en este navegador.')
    calcular()
  } catch (e) {
    cambiar({ abriendo: false, aviso: { texto: (e as Error).message } })
    calcular()
  }
}

/** Guarda una red que viene de fuera, o una copia de la actual, y la deja abierta. */
export async function agregarRed(nombre: string, red: Red, escenarios: Escenario[] | null, aviso: string, plan: Plan | null = null) {
  cancelarTodo()
  await guardarYa()
  poner({ id: `red:${nuevoId()}`, nombre: nombreLibre(nombre), red, escenarios: escenarios ?? escenariosIniciales(), plan }, true)
  cambiar({ aviso: { texto: aviso }, panel: null })
  await guardarYa()
  calcular()
}
function nombreLibre(n: string) {
  const usados = new Set(estado.redes.map((r) => r.nombre))
  if (!usados.has(n)) return n
  let i = 2
  while (usados.has(`${n} ${i}`)) i++
  return `${n} ${i}`
}
export function duplicarRed() {
  const { red, base, escenarios, nombre } = estado
  return agregarRed(`${nombre} (copia)`, red, escenarios, 'Copia guardada. Ahora trabajas en ella.', base?.red === red ? base.plan : null)
}
export function renombrarRed(nombre: string) {
  cambiar({ nombre })
  marcar()
}
export async function eliminarRed(id: string) {
  await borrarRed(id)
  cambiar({ redes: await listarRedes() })
  if (id === estado.id) {
    cambiar({ cambiada: false })
    await abrir({ tipo: 'pais' })
  }
}
/** Descarta los cambios de una zona y vuelve a los datos reales. */
export async function restablecerZona() {
  const ambito = ambitoDeId(estado.id)
  if (!ambito) return
  clearTimeout(guardado)
  guardado = undefined
  const { red } = estado
  await borrarRed(estado.id).catch(() => {})
  poner(await zonaIntacta(ambito), false)
  cambiar({ redes: await listarRedes().catch(() => []), deshacer: [red], aviso: { texto: 'Volviste a los datos reales.', deshacer: true } })
  calcular()
}

/** Se llama una vez, antes de dibujar. */
export async function iniciar() {
  await cargarPais()
  const redes = await listarRedes().catch(() => [])
  const id = recordar.leer(CLAVE_ABIERTA)
  const vieja = redDeVersionAnterior()
  const pendiente = rescatarPendiente(redes)
  const previa = pendiente?.id === id ? pendiente : id ? await guardadaCon(id) : null
  const ambito = id ? ambitoDeId(id) : null
  if (vieja) poner(vieja, true)
  else if (previa) poner(previa, true)
  else poner(await zonaIntacta(ambito ?? { tipo: 'pais' }), false)
  if (vieja) await guardarYa().then(() => localStorage.removeItem(CLAVE_VIEJA))
  else if (previa && previa === pendiente) await guardarYa()
  const nuevo = !recordar.leer(CLAVE_RECORRIDO) && !vieja && !redes.length
  cambiar({ redes: await listarRedes().catch(() => []), recorrido: nuevo && estado.vista === 'plan' && !location.hash.startsWith('#/red/') ? 0 : null })
}
/** Lo último editado antes de cerrar, si el navegador cortó el guardado a la mitad. */
function rescatarPendiente(redes: Ficha[]): Guardada | null {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE_PENDIENTE) ?? 'null') as (Guardada & { fecha: number }) | null
    localStorage.removeItem(CLAVE_PENDIENTE)
    if (!g || redes.some((r) => r.id === g.id && r.fecha >= g.fecha)) return null
    const red = validarRed(g.red)
    return { id: String(g.id), nombre: String(g.nombre), red, escenarios: validarEscenarios(g.escenarios, red), plan: null }
  } catch {
    return null
  }
}
function redDeVersionAnterior(): Guardada | null {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE_VIEJA) ?? 'null')
    if (!g) return null
    const red = validarRed(g.red)
    return { id: 'red:anterior', nombre: 'Mi red anterior', red: conMunicipios(red), escenarios: validarEscenarios(g.escenarios, red), plan: null }
  } catch {
    return null
  }
}
/** Asigna a cada lugar su municipio real, para que use las carreteras del país. */
export function conMunicipios(red: Red): Red {
  const c = catalogo()
  return { ...red, nodos: red.nodos.map((n) => (n.cod ? n : { ...n, cod: c.mun.codigo[municipioCercano(c, n.lat, n.lng)] })) }
}
export function terminarRecorrido() {
  recordar.poner(CLAVE_RECORRIDO, 'visto')
  cambiar({ recorrido: null })
}

// ── Guardado ────────────────────────────────────────────────────────────────
let guardado: ReturnType<typeof setTimeout> | undefined
/** Guardados que van en camino. */
let enCamino = 0
function marcar() {
  if (!estado.cambiada) cambiar({ cambiada: true })
  clearTimeout(guardado)
  guardado = setTimeout(guardarYa, 150)
}
async function guardarYa() {
  clearTimeout(guardado)
  guardado = undefined
  const { id, nombre, red, base, escenarios, cambiada } = estado
  if (!cambiada) return
  enCamino++
  try {
    await guardarRed({ id, nombre, red, escenarios, plan: base?.red === red ? base.plan : null })
    cambiar({ redes: await listarRedes() })
  } catch {
    avisar('El navegador no permite guardar. Descarga una copia para no perder tu red.')
  } finally {
    enCamino--
  }
}
addEventListener('pagehide', () => {
  if (!guardado && !enCamino) return
  // Al cerrarse la página el navegador puede cortar lo que va a IndexedDB; esto se escribe de una vez.
  const { id, nombre, red, escenarios, cambiada } = estado
  if (cambiada) recordar.poner(CLAVE_PENDIENTE, JSON.stringify({ id, nombre, red, escenarios, fecha: Date.now() }))
  void guardarYa()
})
addEventListener('visibilitychange', () => void (document.hidden && guardado && guardarYa()))

// ── Cálculo ─────────────────────────────────────────────────────────────────
let espera: ReturnType<typeof setTimeout> | undefined

function cancelarTodo() {
  clearTimeout(espera)
  cancelar('base')
  cancelar('escenario')
}

const MAX_MEDIR_MS = 12_000
/** Mide las distancias por las calles reales. Sin conexión, o si tarda demasiado, quedan las estimadas. */
async function conCalles(red: Red): Promise<Red> {
  try {
    return await Promise.race([
      cargarFormas().then(() => medirCalles(red)),
      new Promise<Red>((_, falla) => setTimeout(() => falla(new Error('Tardó demasiado')), MAX_MEDIR_MS)),
    ])
  } catch {
    return red
  }
}

/** Calcula el plan de la red actual y del escenario visible, si hace falta. */
export function calcular(retraso = 0) {
  clearTimeout(espera)
  espera = setTimeout(async () => {
    cancelar('base')
    cancelar('escenario')
    const { vista, activo } = estado
    let { red } = estado
    try {
      if (estado.base?.red !== red) {
        cambiar({ calculando: true, error: null })
        const medida = await conCalles(red)
        // Si la red cambió mientras se medía, ya hay otro cálculo en camino.
        if (estado.red !== red) return
        if (medida !== red) cambiar({ red: (red = medida) })
        const plan = await pedirPlan(red, 'base')
        cambiar({ base: { red, plan } })
        // El plan se guarda con la red, para no repetir el cálculo al volver.
        if (estado.cambiada) marcar()
      }
      if (vista === 'escenarios' || vista === 'informe') {
        const orden = [...estado.escenarios].sort((a, b) => Number(b.id === activo) - Number(a.id === activo))
        await Promise.all(
          orden.map(async (escenario) => {
            const previo = estado.planes[escenario.id]
            if (previo?.escenario === escenario && previo.origen === red) return
            cambiar({ calculando: true, error: null })
            const suRed = aplicarEscenario(red, escenario)
            const plan = await pedirPlan(suRed, 'escenario', estado.base!.plan)
            cambiar({ planes: { ...estado.planes, [escenario.id]: { red: suRed, plan, escenario, origen: red } } })
          }),
        )
      }
      cambiar({ calculando: false })
    } catch (e) {
      // Si se canceló, otro cálculo ya tomó el relevo.
      if (!(e instanceof Cancelado)) cambiar({ calculando: false, error: (e as Error).message })
    }
  }, retraso)
}

// ── Cambios en la red ───────────────────────────────────────────────────────
export function cambiarRed(red: Red, aviso?: string) {
  if (red === estado.red) return
  cambiar({
    red,
    deshacer: [...estado.deshacer, estado.red].slice(-MAX_HISTORIAL),
    rehacer: [],
    dia: Math.min(estado.dia, red.parametros.dias - 1),
    ...(aviso ? { aviso: { texto: aviso, deshacer: true } } : {}),
  })
  marcar()
  calcular(300)
}

function mover(de: 'deshacer' | 'rehacer', a: 'deshacer' | 'rehacer') {
  const red = estado[de].at(-1)
  if (!red) return
  const { seleccion } = estado
  const sigue = seleccion && seleccion.tipo !== 'via' && seleccion.id.split('>').every((id) => nodoDe(red, id))
  cambiar({
    red,
    [de]: estado[de].slice(0, -1),
    [a]: [...estado[a], estado.red],
    seleccion: sigue ? seleccion : null,
    dia: Math.min(estado.dia, red.parametros.dias - 1),
    aviso: null,
  })
  marcar()
  calcular(150)
}
export const deshacer = () => mover('deshacer', 'rehacer')
export const rehacer = () => mover('rehacer', 'deshacer')

export function editarNodo(id: string, parte: Partial<Nodo>) {
  const { red } = estado
  const c = catalogo()
  const movido = 'lat' in parte || 'lng' in parte
  const cifras = Object.keys(parte).some((k) => !['nombre', 'municipio', 'lat', 'lng'].includes(k))
  const cambio = (n: Nodo): Nodo => {
    const r = { ...n, ...parte } as Nodo
    if (movido) r.cod = c.mun.codigo[municipioCercano(c, r.lat, r.lng)]
    // Una cifra escrita a mano deja de ser un dato de la fuente.
    if (cifras) {
      delete r.dato
      delete r.nota
    }
    return r
  }
  // Lo medido hasta un lugar deja de valer cuando se mueve.
  const sinEl = (km?: Record<string, number>) => km && Object.fromEntries(Object.entries(km).filter(([k]) => !k.split('>').includes(id)))
  const nueva = { ...red, nodos: red.nodos.map((n) => (n.id === id ? cambio(n) : n)) }
  if (movido && red.kmCarretera) nueva.kmCarretera = sinEl(red.kmCarretera)
  if (movido && red.kmCalles) nueva.kmCalles = sinEl(red.kmCalles)
  cambiarRed(nueva)
}

export function borrarNodo(id: string) {
  const { red } = estado
  const nodo = nodoDe(red, id)
  if (!nodo) return
  cambiar({
    seleccion: null,
    escenarios: estado.escenarios.map((e) => {
      const usa = (r: string) => r.split('>').includes(id)
      if (!e.nodosFuera.includes(id) && !(id in e.calidad) && !e.rutasCerradas.some(usa)) return e
      const { [id]: _, ...calidad } = e.calidad
      return { ...e, calidad, nodosFuera: e.nodosFuera.filter((x) => x !== id), rutasCerradas: e.rutasCerradas.filter((r) => !usa(r)) }
    }),
  })
  cambiarRed(
    { ...red, nodos: red.nodos.filter((n) => n.id !== id), ajustes: red.ajustes.filter((r) => r.de !== id && r.a !== id) },
    `${nodo.nombre} se eliminó.`,
  )
}

export function crearNodo(tipo: TipoNodo, lat: number, lng: number) {
  const { red } = estado
  const letra = { estacion: 'E', acopio: 'A', mercado: 'M' }[tipo]
  let i = 1
  while (nodoDe(red, `${letra}N${i}`)) i++
  const c = catalogo()
  const k = municipioCercano(c, lat, lng)
  const lugar = {
    id: `${letra}N${i}`,
    municipio: c.mun.nombre[k],
    departamento: nombreDepto(c, k),
    cod: c.mun.codigo[k],
    lat: +lat.toFixed(5),
    lng: +lng.toFixed(5),
  }
  const nodo: Nodo =
    tipo === 'estacion' ? { ...lugar, tipo, nombre: `Granja nueva ${i}`, oferta: 5, costo: 8_300_000 }
    : tipo === 'acopio' ? { ...lugar, tipo, nombre: `Acopio nuevo ${i}`, capacidad: 20, merma: 0.12, calidad: 0.9, costoFijo: 1_000_000 }
    : { ...lugar, tipo, nombre: `Mercado nuevo ${i}`, demanda: 2, precio: 12_300_000, calidadMinima: 0.8 }
  cambiarRed({ ...red, nodos: [...red.nodos, nodo] }, `${nodo.nombre} se agregó. Revisa sus datos.`)
  cambiar({ colocando: null, seleccion: { tipo: 'nodo', id: nodo.id } })
}

/** Cambia una ruta. Un valor `undefined` vuelve al automático. */
export function ajustarRuta(de: string, a: string, parte: Partial<AjusteRuta>) {
  const { red } = estado
  const previo = red.ajustes.find((r) => r.de === de && r.a === a)
  const nuevo = JSON.parse(JSON.stringify({ ...previo, ...parte, de, a })) as AjusteRuta
  if (!nuevo.cerrada) delete nuevo.cerrada
  const resto = red.ajustes.filter((r) => r !== previo)
  cambiarRed({ ...red, ajustes: Object.keys(nuevo).length > 2 ? [...resto, nuevo] : resto })
}

export const cambiarParametros = (parte: Partial<Parametros>) =>
  cambiarRed({ ...estado.red, parametros: { ...estado.red.parametros, ...parte } })

// ── Escenarios ──────────────────────────────────────────────────────────────
export function guardarEscenario(e: Escenario) {
  const existe = estado.escenarios.some((x) => x.id === e.id)
  cambiar({ escenarios: existe ? estado.escenarios.map((x) => (x.id === e.id ? e : x)) : [...estado.escenarios, e] })
  marcar()
  calcular(300)
}
export function crearEscenario(parte: Partial<Escenario> = {}) {
  const e = { ...escenarioVacio(), ...parte, id: nuevoId() }
  cambiar({ activo: e.id, comparados: null })
  guardarEscenario(e)
}
export function borrarEscenario(id: string) {
  const { [id]: _, ...planes } = estado.planes
  cambiar({ escenarios: estado.escenarios.filter((e) => e.id !== id), planes, activo: null, comparados: null })
  marcar()
}

// ── Otros ───────────────────────────────────────────────────────────────────
export const avisar = (texto: string) => cambiar({ aviso: { texto } })
export const seleccionar = (seleccion: Seleccion) => cambiar({ seleccion })

export function cambiarTema() {
  const tema = estado.tema === 'claro' ? 'oscuro' : 'claro'
  recordar.poner(CLAVE_TEMA, tema)
  cambiar({ tema })
}

export function irA(vista: Vista) {
  if (location.hash !== `#/${vista}`) location.hash = `#/${vista}`
}
addEventListener('hashchange', () => {
  if (location.hash.startsWith('#/red/')) return
  cambiar({ vista: vistaDeDireccion(), seleccion: null, colocando: null, comparados: null })
  calcular()
})
