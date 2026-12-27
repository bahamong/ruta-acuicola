import { lazy, Suspense } from 'preact/compat'
import { useState } from 'preact/hooks'
import { cambiar, usar, type Calculado } from '../estado/almacen'
import { Diagrama } from './Diagrama'
import { DIAS } from './formato'

const Mapa = lazy(() => import('./Mapa'))

/** Zona principal: la misma red como mapa o como diagrama. */
export function Escenario2D({ c }: { c: Calculado }) {
  const [modo, setModo] = useState<'mapa' | 'diagrama'>('mapa')
  const dia = usar((e) => e.dia)
  const dias = c.red.parametros.dias
  return (
    <div class="lamina">
      <div class="lamina-barra">
        <div class="segmentos" role="group" aria-label="Forma de ver la red">
          <button aria-pressed={modo === 'mapa'} onClick={() => setModo('mapa')}>Mapa</button>
          <button aria-pressed={modo === 'diagrama'} onClick={() => setModo('diagrama')}>Diagrama</button>
        </div>
        {dias > 1 && (
          <div class="segmentos dias" role="group" aria-label="Día">
            {DIAS.slice(0, dias).map((d, i) => (
              <button key={d} aria-label={d} aria-pressed={dia === i} onClick={() => cambiar({ dia: i })}>{d.slice(0, 2)}</button>
            ))}
          </div>
        )}
      </div>
      {modo === 'mapa' ? (
        <Suspense fallback={<div class="mapa cargando" role="status">Abriendo el mapa…</div>}>
          <Mapa c={c} />
        </Suspense>
      ) : (
        <Diagrama c={c} />
      )}
    </div>
  )
}
