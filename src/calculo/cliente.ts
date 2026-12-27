import type { ResultadoGenetico } from '../motor/genetico'
import type { Plan, Red } from '../motor/tipos'

export type Mensaje =
  | { tipo: 'plan'; red: Red }
  | { tipo: 'estimar'; redes: Red[] }
  | { tipo: 'capacidad'; red: Red }
  | { tipo: 'genetico'; red: Red }
export type Respuesta = { ok: true; datos: unknown } | { ok: false; error: string }

/** Se lanza cuando un cálculo deja de hacer falta. No es un fallo. */
export class Cancelado extends Error {}

interface Tarea {
  mensaje: Mensaje
  grupo: string
  resolver: (v: unknown) => void
  rechazar: (e: Error) => void
}
interface Obrero {
  worker: Worker
  tarea: Tarea | null
}

const MAXIMO = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1))
const REPOSO_MS = 15_000

const cola: Tarea[] = []
let obreros: Obrero[] = []
let reposo: ReturnType<typeof setTimeout> | undefined

function despedir(o: Obrero) {
  o.worker.terminate()
  obreros = obreros.filter((x) => x !== o)
}

function contratar(): Obrero {
  const o: Obrero = {
    worker: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    tarea: null,
  }
  o.worker.onmessage = ({ data }: MessageEvent<Respuesta>) => {
    const t = o.tarea
    o.tarea = null
    if (data.ok) t?.resolver(data.datos)
    else {
      t?.rechazar(new Error(data.error))
      // Tras un fallo el optimizador puede quedar dañado: se empieza con uno limpio.
      despedir(o)
    }
    repartir()
  }
  o.worker.onerror = (e) => {
    e.preventDefault()
    o.tarea?.rechazar(new Error('No se pudo cargar el optimizador. Revisa tu conexión y vuelve a intentarlo.'))
    despedir(o)
    repartir()
  }
  obreros.push(o)
  return o
}

function repartir() {
  clearTimeout(reposo)
  while (cola.length) {
    const libre = obreros.find((o) => !o.tarea) ?? (obreros.length < MAXIMO ? contratar() : undefined)
    if (!libre) return
    libre.tarea = cola.shift()!
    libre.worker.postMessage(libre.tarea.mensaje)
  }
  // Cada obrero ocupa memoria: sin trabajo, se cierran todos.
  if (obreros.every((o) => !o.tarea)) {
    reposo = setTimeout(() => {
      if (obreros.every((o) => !o.tarea)) [...obreros].forEach(despedir)
    }, REPOSO_MS)
  }
}

function pedir<T>(mensaje: Mensaje, grupo: string): Promise<T> {
  return new Promise<T>((resolver, rechazar) => {
    cola.push({ mensaje, grupo, resolver: resolver as (v: unknown) => void, rechazar })
    repartir()
  })
}

/** Detiene los cálculos de un grupo, estén en cola o en marcha. */
export function cancelar(grupo: string) {
  for (let i = cola.length - 1; i >= 0; i--) {
    if (cola[i].grupo === grupo) cola.splice(i, 1)[0].rechazar(new Cancelado())
  }
  for (const o of [...obreros]) {
    if (o.tarea?.grupo === grupo) {
      o.tarea.rechazar(new Cancelado())
      despedir(o)
    }
  }
  repartir()
}

export const pedirPlan = (red: Red, grupo: string) => pedir<Plan>({ tipo: 'plan', red }, grupo)
export const pedirCapacidad = (red: Red, grupo: string) =>
  pedir<{ veces: number; limite: 'cosecha' | 'acopios' | 'rutas' }>({ tipo: 'capacidad', red }, grupo)
export const pedirGenetico = (red: Red, grupo: string) => pedir<ResultadoGenetico>({ tipo: 'genetico', red }, grupo)

/** Ganancia estimada de muchas redes, repartidas entre los obreros. */
export async function estimar(redes: Red[], grupo: string): Promise<number[]> {
  const bloque = Math.max(4, Math.ceil(redes.length / (MAXIMO * 3)))
  const partes: Promise<number[]>[] = []
  for (let i = 0; i < redes.length; i += bloque) {
    partes.push(pedir<number[]>({ tipo: 'estimar', redes: redes.slice(i, i + bloque) }, grupo))
  }
  return (await Promise.all(partes)).flat()
}
