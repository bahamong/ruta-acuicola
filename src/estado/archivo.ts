import type { Escenario } from '../motor/escenarios'
import type { Plan, Red } from '../motor/tipos'

// Las redes se guardan en IndexedDB: una del país completo no cabe en localStorage.

/** Lo justo para mostrar la lista de redes sin abrirlas. */
export interface Ficha {
  id: string
  nombre: string
  lugares: number
  /** Milisegundos desde 1970. */
  fecha: number
}
export interface Guardada {
  id: string
  nombre: string
  red: Red
  escenarios: Escenario[]
  plan: Plan | null
}

let abierta: Promise<IDBDatabase> | undefined
function base() {
  return (abierta ??= new Promise((listo, falla) => {
    const p = indexedDB.open('ruta-acuicola', 1)
    p.onupgradeneeded = () => {
      p.result.createObjectStore('redes', { keyPath: 'id' })
      p.result.createObjectStore('fichas', { keyPath: 'id' })
    }
    p.onsuccess = () => listo(p.result)
    p.onerror = () => falla(p.error)
  }))
}
async function con<T>(modo: IDBTransactionMode, f: (redes: IDBObjectStore, fichas: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const t = (await base()).transaction(['redes', 'fichas'], modo)
  const pedido = f(t.objectStore('redes'), t.objectStore('fichas'))
  // Sin esperar más pedidos: así también se guarda si la página se está cerrando.
  t.commit()
  return new Promise((listo, falla) => {
    t.oncomplete = () => listo(pedido?.result as T)
    t.onerror = t.onabort = () => falla(t.error)
  })
}

export const listarRedes = async () => (await con<Ficha[]>('readonly', (_, f) => f.getAll())).sort((a, b) => b.fecha - a.fecha)
export const leerRed = (id: string) => con<Guardada | undefined>('readonly', (r) => r.get(id))
export const guardarRed = (g: Guardada) =>
  con<void>('readwrite', (r, f) => {
    r.put(g)
    f.put({ id: g.id, nombre: g.nombre, lugares: g.red.nodos.length, fecha: Date.now() } satisfies Ficha)
  })
export const borrarRed = (id: string) =>
  con<void>('readwrite', (r, f) => {
    r.delete(id)
    f.delete(id)
  })
