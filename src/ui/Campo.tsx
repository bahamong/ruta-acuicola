import { useId, useState } from 'preact/hooks'

interface Props {
  etiqueta: string
  valor: number | undefined
  alCambiar: (v: number | undefined) => void
  unidad?: string
  /** Lo que se escribe es el valor por esta escala: 100 para porcentajes. */
  escala?: number
  min?: number
  max?: number
  /** Texto cuando está vacío. Permite dejarlo vacío. */
  automatico?: string
  ayuda?: string
  oculta?: boolean
}

const redondo = (v: number) => String(+v.toFixed(6)).replace('.', ',')

/** Número que se guarda al salir del campo o pulsar Entrar, con el error al lado. */
export function Campo(p: Props) {
  const { escala = 1, min = 0, max = Infinity } = p
  const id = useId()
  const [borrador, setBorrador] = useState<string | null>(null)
  const [error, setError] = useState('')
  const visible = borrador ?? (p.valor === undefined ? '' : redondo(p.valor * escala))

  const guardar = () => {
    if (borrador === null) return
    const s = borrador.trim()
    if (s === '' && p.automatico) {
      p.alCambiar(undefined)
      setBorrador(null)
      return setError('')
    }
    const v = Number(s.replace(',', '.'))
    if (s === '' || !Number.isFinite(v)) return setError('Escribe un número.')
    if (v < min || v > max) return setError(max === Infinity ? `Debe ser ${min} o más.` : `Debe estar entre ${min} y ${max}.`)
    setError('')
    setBorrador(null)
    if (v / escala !== p.valor) p.alCambiar(v / escala)
  }

  return (
    <div class={`campo ${error ? 'con-error' : ''}`}>
      <label for={id} class={p.oculta ? 'solo-lector' : ''}>{p.etiqueta}</label>
      <span class="campo-caja">
        <input
          id={id}
          inputMode="decimal"
          autocomplete="off"
          value={visible}
          placeholder={p.automatico}
          aria-invalid={!!error}
          aria-describedby={error || p.ayuda ? `${id}-a` : undefined}
          onInput={(e) => setBorrador(e.currentTarget.value)}
          onBlur={guardar}
          onKeyDown={(e) => {
            if (e.key === 'Enter') guardar()
            if (e.key === 'Escape') {
              setBorrador(null)
              setError('')
            }
          }}
        />
        {p.unidad && <span class="unidad">{p.unidad}</span>}
      </span>
      {(error || p.ayuda) && <small id={`${id}-a`}>{error || p.ayuda}</small>}
    </div>
  )
}

export function CampoTexto({ etiqueta, valor, alCambiar, oculta }: {
  etiqueta: string
  valor: string
  alCambiar: (v: string) => void
  oculta?: boolean
}) {
  const id = useId()
  return (
    <div class="campo">
      <label for={id} class={oculta ? 'solo-lector' : ''}>{etiqueta}</label>
      <span class="campo-caja">
        <input
          id={id}
          value={valor}
          maxLength={80}
          autocomplete="off"
          onChange={(e) => {
            const v = e.currentTarget.value.trim()
            if (v) alCambiar(v)
            else e.currentTarget.value = valor
          }}
        />
      </span>
    </div>
  )
}

export function Deslizador({ etiqueta, valor, min, max, paso = 5, alCambiar }: {
  etiqueta: string
  valor: number
  min: number
  max: number
  paso?: number
  alCambiar: (v: number) => void
}) {
  const id = useId()
  const [local, setLocal] = useState<number | null>(null)
  const v = local ?? valor
  return (
    <div class="deslizador">
      <label for={id}>{etiqueta}</label>
      <output for={id}>{v > 0 ? '+' : v < 0 ? '−' : ''}{Math.abs(v)} %</output>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={paso}
        value={v}
        onInput={(e) => setLocal(Number(e.currentTarget.value))}
        onChange={(e) => {
          setLocal(null)
          alCambiar(Number(e.currentTarget.value))
        }}
      />
    </div>
  )
}
