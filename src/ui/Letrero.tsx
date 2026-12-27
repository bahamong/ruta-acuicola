import type { Calculado } from '../estado/almacen'
import { mercados, nodoDe } from '../motor/red'
import { dinero, plural, toneladas } from './formato'

/** Resumen del plan como señal de carretera: verde el plan normal, naranja un escenario. */
export function Letrero({ c, titulo, obra, espera }: { c: Calculado; titulo: string; obra?: boolean; espera: boolean }) {
  const { red, plan } = c
  const porMunicipio = new Map<string, [nombre: string, t: number]>()
  for (const e of plan.envios) {
    const n = nodoDe(red, e.ruta.split('>')[1])
    if (n?.tipo !== 'mercado') continue
    // Por código: hay municipios que se llaman igual en departamentos distintos.
    const k = n.cod ?? n.municipio
    porMunicipio.set(k, [n.municipio || n.nombre, (porMunicipio.get(k)?.[1] ?? 0) + e.llega])
  }
  const destinos = [...porMunicipio.values()].sort((a, b) => b[1] - a[1])
  const visibles = destinos.slice(0, 6)
  const resto = destinos.slice(6)
  const total = mercados(red).filter((m) => m.demanda > 0).length
  const sin = Object.keys(plan.faltante).length

  return (
    <section class={`letrero ${obra ? 'obra' : ''}`} aria-label={titulo} aria-busy={espera}>
      <h2>{titulo}</h2>
      <p class="letrero-cifra">
        {dinero(plan.cuentas.ganancia)}
        <span>de ganancia {red.parametros.dias > 1 ? `en ${red.parametros.dias} días` : 'al día'}</span>
      </p>
      <p class="letrero-frase">
        {toneladas(plan.entregado)} para {plural(total, 'mercado', 'mercados')}.{' '}
        {sin === 0 ? (plan.entregado > plan.pedido * 0.99995 ? 'Todos reciben su pedido completo.' : 'Todos reciben al menos el 98 % de su pedido.') : `${plural(sin, 'queda', 'quedan')} con faltantes.`}
      </p>
      {visibles.length > 0 && (
        <dl>
          {visibles.map(([m, t]) => (
            <div key={m}>
              <dt>{m}</dt>
              <dd>{toneladas(t)}</dd>
            </div>
          ))}
          {resto.length > 0 && (
            <div class="letrero-resto">
              <dt>{plural(resto.length, 'municipio más', 'municipios más')}</dt>
              <dd>{toneladas(resto.reduce((s, [, t]) => s + t, 0))}</dd>
            </div>
          )}
        </dl>
      )}
    </section>
  )
}
