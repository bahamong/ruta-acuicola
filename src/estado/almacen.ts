import { useEffect, useState } from 'preact/hooks'
import { Cancelado, cancelar, pedirPlan } from '../calculo/cliente'
import ejemplo from '../datos/ejemplo.json'
import planEjemplo from '../datos/plan-ejemplo.json'
import { validarEscenarios, validarRed } from '../datos/validar'
import { aplicarEscenario, escenarioVacio, type Escenario } from '../motor/escenarios'
import type { AjusteRuta, Nodo, Parametros, Plan, Red, TipoNodo } from '../motor/tipos'

export type Vista = 'plan' | 'escenarios' | 'analisis' | 'datos' | 'modelo' | 'informe'
export type Seleccion = { tipo: 'nodo' | 'ruta'; id: string } | null
export interface Calculado {
  /** Red con la que se calculó. Si ya no es la actual, el plan está desactualizado. */
  red: Red
  plan: Plan
}

export interface Estado {
  red: Red
  base: Calculado | null
  escenarios: Escenario[]
  /** Escenario que se ve en la vista Escenarios. */
  activo: string | null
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
}

const CLAVE = 'ruta-acuicola-1'
const CLAVE_TEMA = 'ruta-acuicola-tema'
const MAX_HISTORIAL = 40

export const redEjemplo = ejemplo as Red

const nuevoId = () => `e${Date.now().toString(36)}`
export const escenariosIniciales = (): Escenario[] => [
  { ...escenarioVacio(), id: 'e1', nombre: 'Cierre de la vía al Llano', sinPasoEntreDepartamentos: true },
  { ...escenarioVacio(), id: 'e2', nombre: 'Combustible más caro', combustible: 25 },
  { ...escenarioVacio(), id: 'e3', nombre: 'Semana Santa', demanda: 60 },
]

function leer(): Pick<Estado, 'red' | 'base' | 'escenarios'> {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? 'null')
    if (g) {
      const red = validarRed(g.red)
      const plan = g.plan?.cuentas && Array.isArray(g.plan.envios) ? (g.plan as Plan) : null
      return { red, base: plan && { red, plan }, escenarios: validarEscenarios(g.escenarios, red) }
    }
  } catch {
    // Datos dañados o almacenamiento bloqueado: se empieza con el ejemplo.
  }
  // El plan del ejemplo viene calculado: la primera visita no espera al optimizador.
  return { red: redEjemplo, base: { red: redEjemplo, plan: planEjemplo as Plan }, escenarios: escenariosIniciales() }
}

function leerTema(): Estado['tema'] {
  try {
    const t = localStorage.getItem(CLAVE_TEMA)
    if (t === 'claro' || t === 'oscuro') return t
  } catch {
    // Sin almacenamiento: manda el sistema.
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
}

const VISTAS: Vista[] = ['plan', 'escenarios', 'analisis', 'datos', 'modelo', 'informe']
export function vistaDeDireccion(): Vista {
  const v = location.hash.replace(/^#\/?/, '')
  return VISTAS.find((x) => x === v) ?? 'plan'
}

let estado: Estado = {
  ...leer(),
  activo: null,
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

// ── Guardado ────────────────────────────────────────────────────────────────
let guardado: ReturnType<typeof setTimeout> | undefined
function guardar() {
  clearTimeout(guardado)
  guardado = setTimeout(guardarYa, 400)
}
function guardarYa() {
  clearTimeout(guardado)
  guardado = undefined
  const { red, base, escenarios } = estado
  try {
    const plan = base?.red === red ? base.plan : null
    localStorage.setItem(CLAVE, JSON.stringify({ red, plan, escenarios }))
  } catch {
    avisar('El navegador no permite guardar. Exporta tu red para no perderla.')
  }
}
addEventListener('pagehide', () => guardado && guardarYa())

// ── Cálculo ─────────────────────────────────────────────────────────────────
let espera: ReturnType<typeof setTimeout> | undefined

/** Calcula el plan de la red actual y del escenario visible, si hace falta. */
export function calcular(retraso = 0) {
  clearTimeout(espera)
  espera = setTimeout(async () => {
    cancelar('base')
    cancelar('escenario')
    const { red, vista, activo } = estado
    try {
      if (estado.base?.red !== red) {
        cambiar({ calculando: true, error: null })
        const plan = await pedirPlan(red, 'base')
        cambiar({ base: { red, plan } })
        guardar()
      }
      if (vista === 'escenarios' || vista === 'informe') {
        const orden = [...estado.escenarios].sort((a, b) => Number(b.id === activo) - Number(a.id === activo))
        await Promise.all(
          orden.map(async (escenario) => {
            const previo = estado.planes[escenario.id]
            if (previo?.escenario === escenario && previo.origen === red) return
            cambiar({ calculando: true, error: null })
            const suRed = aplicarEscenario(red, escenario)
            const plan = await pedirPlan(suRed, 'escenario')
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
  guardar()
  calcular(300)
}

function mover(de: 'deshacer' | 'rehacer', a: 'deshacer' | 'rehacer') {
  const red = estado[de].at(-1)
  if (!red) return
  const { seleccion } = estado
  const sigue = !seleccion || seleccion.id.split('>').every((id) => red.nodos.some((n) => n.id === id))
  cambiar({
    red,
    [de]: estado[de].slice(0, -1),
    [a]: [...estado[a], estado.red],
    seleccion: sigue ? seleccion : null,
    dia: Math.min(estado.dia, red.parametros.dias - 1),
    aviso: null,
  })
  guardar()
  calcular(150)
}
export const deshacer = () => mover('deshacer', 'rehacer')
export const rehacer = () => mover('rehacer', 'deshacer')

export function editarNodo(id: string, parte: Partial<Nodo>) {
  const { red } = estado
  const movido = 'lat' in parte || 'lng' in parte
  const kmCarretera =
    movido && red.kmCarretera
      ? Object.fromEntries(Object.entries(red.kmCarretera).filter(([k]) => !k.split('>').includes(id)))
      : red.kmCarretera
  cambiarRed({
    ...red,
    nodos: red.nodos.map((n) => (n.id === id ? ({ ...n, ...parte } as Nodo) : n)),
    ...(kmCarretera ? { kmCarretera } : {}),
  })
}

export function borrarNodo(id: string) {
  const { red } = estado
  const nodo = red.nodos.find((n) => n.id === id)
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
  while (red.nodos.some((n) => n.id === `${letra}${i}`)) i++
  const cerca = [...red.nodos].sort((a, b) => Math.hypot(a.lat - lat, a.lng - lng) - Math.hypot(b.lat - lat, b.lng - lng))[0]
  const lugar = {
    id: `${letra}${i}`,
    municipio: cerca?.municipio ?? '',
    departamento: cerca?.departamento ?? '',
    lat: +lat.toFixed(5),
    lng: +lng.toFixed(5),
  }
  const nodo: Nodo =
    tipo === 'estacion' ? { ...lugar, tipo, nombre: `Estación nueva ${i}`, oferta: 50, costo: 9_500_000 }
    : tipo === 'acopio' ? { ...lugar, tipo, nombre: `Acopio nuevo ${i}`, capacidad: 100, merma: 0.08, calidad: 0.92, costoFijo: 1_600_000 }
    : { ...lugar, tipo, nombre: `Súper nuevo ${i}`, demanda: 10, precio: 14_500_000, calidadMinima: 0.8 }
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

export function cargarRed(red: Red, escenarios: Escenario[] | null, aviso: string) {
  const ids = new Set(red.nodos.map((n) => n.id))
  const sirven = estado.escenarios.filter((e) =>
    [...e.nodosFuera, ...Object.keys(e.calidad), ...e.rutasCerradas.flatMap((r) => r.split('>'))].every((id) => ids.has(id)),
  )
  cambiar({ escenarios: escenarios ?? sirven, activo: null, planes: {}, seleccion: null })
  cambiarRed(red, aviso)
}

// ── Escenarios ──────────────────────────────────────────────────────────────
export function guardarEscenario(e: Escenario) {
  const existe = estado.escenarios.some((x) => x.id === e.id)
  cambiar({ escenarios: existe ? estado.escenarios.map((x) => (x.id === e.id ? e : x)) : [...estado.escenarios, e] })
  guardar()
  calcular(300)
}
export function crearEscenario(copia?: Escenario) {
  const e = copia ? { ...copia, id: nuevoId(), nombre: `${copia.nombre} (copia)` } : { ...escenarioVacio(), id: nuevoId() }
  cambiar({ activo: e.id })
  guardarEscenario(e)
}
export function borrarEscenario(id: string) {
  const { [id]: _, ...planes } = estado.planes
  cambiar({ escenarios: estado.escenarios.filter((e) => e.id !== id), planes, activo: null })
  guardar()
}

// ── Otros ───────────────────────────────────────────────────────────────────
export const avisar = (texto: string) => cambiar({ aviso: { texto } })
export const seleccionar = (seleccion: Seleccion) => cambiar({ seleccion })

export function cambiarTema() {
  const tema = estado.tema === 'claro' ? 'oscuro' : 'claro'
  try {
    localStorage.setItem(CLAVE_TEMA, tema)
  } catch {
    // Vale para esta visita.
  }
  cambiar({ tema })
}

export function irA(vista: Vista) {
  if (location.hash !== `#/${vista}`) location.hash = `#/${vista}`
}
addEventListener('hashchange', () => {
  if (location.hash.startsWith('#/red/')) return
  cambiar({ vista: vistaDeDireccion(), seleccion: null, colocando: null })
  calcular()
})
