import { useEffect, useRef, useState } from 'preact/hooks'

const MARGEN = 8
const SIN_VENTANA = 60

/** Dibuja solo las filas que se ven: una tabla de mil lugares pesa lo mismo que una de treinta. */
export function useVentana(filas: number, alto: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [r, setR] = useState<[number, number]>([0, 40])
  const medir = () => {
    const e = ref.current
    if (!e) return
    const desde = Math.max(0, Math.floor(e.scrollTop / alto) - MARGEN)
    const hasta = Math.ceil((e.scrollTop + e.clientHeight) / alto) + MARGEN
    setR(([a, b]) => (a === desde && b === hasta ? [a, b] : [desde, hasta]))
  }
  useEffect(medir, [filas])
  if (filas <= SIN_VENTANA) return { ref, medir, desde: 0, hasta: filas, antes: 0, despues: 0 }
  const desde = Math.min(r[0], Math.max(0, filas - 1))
  const hasta = Math.min(filas, r[1])
  return { ref, medir, desde, hasta, antes: desde * alto, despues: (filas - hasta) * alto }
}
