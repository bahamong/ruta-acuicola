import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { Cancelado, cancelar, estimar } from '../calculo/cliente'
import type { Red } from '../motor/tipos'

export type Carga<T> = { datos?: T; error?: string }

/** Corre un cálculo al cambiar `clave` y lo cancela al salir. */
export function useCalculo<T>(grupo: string, clave: unknown[], f: () => Promise<T>): Carga<T> {
  const [r, setR] = useState<Carga<T>>({})
  useEffect(() => {
    let vale = true
    setR({})
    f().then(
      (datos) => vale && setR({ datos }),
      (e: Error) => vale && !(e instanceof Cancelado) && setR({ error: e.message }),
    )
    return () => {
      vale = false
      cancelar(grupo)
    }
  }, clave)
  return r
}

export function Bloque<T>({ titulo, texto, carga, children, ancho }: {
  titulo: string
  texto: string
  carga: Carga<T>
  children: (d: T) => ComponentChildren
  ancho?: boolean
}) {
  return (
    <section class={`bloque ${ancho ? 'ancho' : ''}`} aria-busy={!carga.datos && !carga.error}>
      <h2>{titulo}</h2>
      <p>{texto}</p>
      {carga.error ? <p class="error" role="alert">{carga.error}</p> : carga.datos === undefined ? <div class="espera" role="status">Calculando…</div> : children(carga.datos)}
    </section>
  )
}

export const ganancias = async (redes: Red[], grupo: string) => (await estimar(redes, grupo)).map((e) => e.ganancia)
