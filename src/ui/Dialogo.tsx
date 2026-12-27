import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'

/** Ventana sobre la página. Se cierra con Escape o al pulsar fuera. */
export function Dialogo({ titulo, clase = '', alCerrar, children }: { titulo: string; clase?: string; alCerrar: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null)
  // Antes de pintar: lo que se teclee enseguida ya cae en el campo.
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      class={`dialogo ${clase}`}
      aria-label={titulo}
      onCancel={(e) => { e.preventDefault(); alCerrar() }}
      onClick={(e) => e.target === ref.current && alCerrar()}
    >
      <div class="dialogo-cuerpo">{children}</div>
    </dialog>
  )
}
