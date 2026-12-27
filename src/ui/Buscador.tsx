import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks'
import { cambiar } from '../estado/almacen'
import { buscar, prepararZonas, type Hallazgo } from '../estado/buscar'
import { Dialogo } from './Dialogo'
import { Icono } from './Icono'

/** Campo con resultados debajo, que se recorren con las flechas. */
export function CampoBusqueda({ grupos, ejemplo, alElegir, porGrupo }: {
  grupos?: Hallazgo['grupo'][]
  ejemplo: string
  alElegir: () => void
  porGrupo?: number
}) {
  const id = useId()
  const [texto, setTexto] = useState('')
  const [i, setI] = useState(0)
  const [listo, setListo] = useState(false)
  const campo = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!grupos) campo.current?.focus()
    prepararZonas().catch(() => {}).then(() => setListo(true))
  }, [])
  const hallados = useMemo(() => buscar(texto, grupos, porGrupo), [texto, listo])
  const elegir = (h?: Hallazgo) => {
    if (!h) return
    alElegir()
    h.elegir()
  }
  useEffect(() => document.getElementById(`${id}-${i}`)?.scrollIntoView({ block: 'nearest' }), [i])
  return (
    <>
      <div class="busqueda-campo">
        <Icono n="buscar" />
        <input
          ref={campo}
          role="combobox"
          aria-expanded={hallados.length > 0}
          aria-controls={`${id}-lista`}
          aria-activedescendant={hallados.length ? `${id}-${i}` : undefined}
          aria-label={ejemplo}
          placeholder={ejemplo}
          autocomplete="off"
          spellcheck={false}
          value={texto}
          onInput={(e) => { setTexto(e.currentTarget.value); setI(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setI((i + (e.key === 'ArrowDown' ? 1 : hallados.length - 1)) % Math.max(1, hallados.length))
            }
            if (e.key === 'Enter') elegir(hallados[i])
          }}
        />
      </div>
      <ul class="hallazgos" id={`${id}-lista`} role="listbox" aria-label="Resultados">
        {hallados.map((h, k) => (
          <li
            key={h.id}
            id={`${id}-${k}`}
            role="option"
            aria-selected={k === i}
            onPointerMove={() => k !== i && setI(k)}
            onClick={() => elegir(h)}
          >
            {h.grupo !== hallados[k - 1]?.grupo && <small class="hallazgo-grupo">{h.grupo}</small>}
            <span><b>{h.texto}</b> <small>{h.detalle}</small></span>
          </li>
        ))}
      </ul>
      {texto && !hallados.length && <p class="nota" role="status">{listo ? 'No hay lugares con ese nombre.' : 'Buscando…'}</p>}
    </>
  )
}

export function Buscador() {
  const cerrar = () => cambiar({ panel: null })
  return (
    <Dialogo titulo="Buscar" clase="buscador" alCerrar={cerrar}>
      <CampoBusqueda ejemplo="Busca un municipio, un pueblo o una vista" alElegir={cerrar} />
    </Dialogo>
  )
}
