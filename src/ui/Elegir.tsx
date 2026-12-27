import { useId, useMemo, useState } from 'preact/hooks'
import { plano } from './formato'

export interface Opcion {
  id: string
  texto: string
  detalle?: string
}
const VISIBLES = 8

/** Lista larga que se filtra escribiendo. Las opciones se piden solo al usarla. */
export function Elegir({ etiqueta, ejemplo, opciones, alElegir }: { etiqueta: string; ejemplo: string; opciones: () => Opcion[]; alElegir: (id: string) => void }) {
  const id = useId()
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [i, setI] = useState(0)
  const todas = useMemo(() => (abierto ? opciones().map((o) => ({ ...o, buscable: plano(`${o.texto} ${o.detalle ?? ''}`) })) : []), [abierto])
  const palabras = plano(texto).split(/\s+/).filter(Boolean)
  const hallados = todas
    .filter((o) => palabras.every((p) => o.buscable.includes(p)))
    .sort((a, b) => Number(b.buscable.startsWith(palabras[0] ?? '')) - Number(a.buscable.startsWith(palabras[0] ?? '')))
    .slice(0, VISIBLES)
  const elegir = (o?: Opcion) => {
    if (!o) return
    setTexto('')
    setAbierto(false)
    alElegir(o.id)
  }
  return (
    <div class="campo elegir" onFocusOut={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setAbierto(false)}>
      <label for={id}>{etiqueta}</label>
      <span class="campo-caja">
        <input
          id={id}
          role="combobox"
          aria-expanded={abierto}
          aria-controls={`${id}-l`}
          aria-activedescendant={abierto && hallados.length ? `${id}-${i}` : undefined}
          autocomplete="off"
          placeholder={ejemplo}
          value={texto}
          onFocus={() => setAbierto(true)}
          onInput={(e) => { setTexto(e.currentTarget.value); setAbierto(true); setI(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setAbierto(true)
              setI((i + (e.key === 'ArrowDown' ? 1 : hallados.length - 1)) % Math.max(1, hallados.length))
            }
            if (e.key === 'Enter') elegir(hallados[i])
            if (e.key === 'Escape') setAbierto(false)
          }}
        />
      </span>
      {abierto && (
        <ul class="hallazgos flotante" id={`${id}-l`} role="listbox" aria-label={etiqueta}>
          {hallados.map((o, k) => (
            // onPointerDown con preventDefault: el campo no pierde el foco antes de elegir.
            <li key={o.id} id={`${id}-${k}`} role="option" aria-selected={k === i} onPointerDown={(e) => e.preventDefault()} onPointerMove={() => k !== i && setI(k)} onClick={() => elegir(o)}>
              <span><b>{o.texto}</b> {o.detalle && <small>{o.detalle}</small>}</span>
            </li>
          ))}
          {!hallados.length && <li class="nota">Sin coincidencias.</li>}
        </ul>
      )}
    </div>
  )
}
