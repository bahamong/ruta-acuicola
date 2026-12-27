import type { ComponentChildren } from 'preact'
import { cambiar, usar } from '../estado/almacen'
import { compararPlanes } from '../motor/analisis'
import type { Plan } from '../motor/tipos'
import { cambioDinero, decimal, describir, dinero, entero, porciento, toneladas } from './formato'
import { Icono } from './Icono'
import { MiniMapa } from './MiniMapa'

const abre = (p: Plan) => new Set(p.acopios.map((u) => u.acopio)).size
const atendido = (p: Plan) => (p.pedido ? p.entregado / p.pedido : 1)
interface Fila {
  nombre: string
  valor: (p: Plan) => number
  f: (v: number) => string
  /** 1 si más es mejor, −1 si menos es mejor. */
  mejor: 1 | -1
}
const FILAS: Fila[] = [
  { nombre: 'Pedidos atendidos', valor: atendido, f: (v) => porciento(v, 1), mejor: 1 },
  { nombre: 'Pescado entregado', valor: (p) => p.entregado, f: toneladas, mejor: 1 },
  { nombre: 'Mercados con faltantes', valor: (p) => Object.keys(p.faltante).length, f: entero, mejor: -1 },
  { nombre: 'Transporte', valor: (p) => p.cuentas.transporte, f: dinero, mejor: -1 },
  { nombre: 'Multas', valor: (p) => p.cuentas.multas, f: dinero, mejor: -1 },
  { nombre: 'Acopios abiertos', valor: abre, f: entero, mejor: -1 },
  { nombre: 'Recorrido', valor: (p) => p.km, f: (v) => `${entero(v)} km`, mejor: -1 },
  { nombre: 'CO₂', valor: (p) => p.co2 / 1000, f: (v) => `${decimal(v)} t`, mejor: -1 },
]

/** El plan de hoy y hasta cuatro escenarios, con sus mapas y las mismas medidas en cada fila. */
export function Comparacion({ ids }: { ids: string[] }) {
  const red = usar((e) => e.red)
  const base = usar((e) => e.base)!
  const escenarios = usar((e) => e.escenarios)
  const planes = usar((e) => e.planes)
  const columnas = [
    { id: 'hoy', nombre: 'Hoy', texto: 'El plan actual', c: base },
    ...ids.flatMap((id) => {
      const e = escenarios.find((x) => x.id === id)
      const c = planes[id]
      return e ? [{ id, nombre: e.nombre, texto: describir(red, e).join('. ') || 'Sin cambios', c: c?.escenario === e && c.origen === red ? c : null }] : []
    }),
  ]
  const celda = (x: ComponentChildren, k: string, gana = false) => <td key={k} class={gana ? 'gana' : ''}>{x}</td>
  return (
    <div class="pagina comparacion">
      <button class="volver" onClick={() => cambiar({ comparados: null })}><Icono n="atras" t={18} /> Todos los escenarios</button>
      <h1>Escenarios lado a lado</h1>
      <div class="comparacion-caja">
        <table>
          <thead>
            <tr>
              <td />
              {columnas.map((x) => (
                <th key={x.id} scope="col">
                  {x.c ? <MiniMapa c={x.c} zona={red.nodos} titulo={x.nombre} /> : <div class="mini-mapa espera" role="status">Calculando…</div>}
                  <strong>{x.nombre}</strong>
                  <small>{x.texto}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr class="comparacion-ganancia">
              <th scope="row">Ganancia</th>
              {columnas.map((x) => {
                if (!x.c) return celda('', x.id)
                const { d, igual } = compararPlanes(base.plan, x.c.plan)
                return celda(
                  <>
                    <b>{dinero(x.c.plan.cuentas.ganancia)}</b>
                    {x.id !== 'hoy' && <span class={`delta ${igual ? '' : d < 0 ? 'baja' : 'sube'}`}>{igual ? 'Casi igual' : cambioDinero(d)}</span>}
                  </>,
                  x.id,
                )
              })}
            </tr>
            {FILAS.map((f) => {
              const valores = columnas.map((x) => (x.c ? f.valor(x.c.plan) : null))
              const hay = valores.filter((v) => v !== null)
              const mejor = f.mejor === 1 ? Math.max(...hay) : Math.min(...hay)
              // Si todos empatan no gana nadie.
              const empate = new Set(hay.map(f.f)).size < 2
              return (
                <tr key={f.nombre}>
                  <th scope="row">{f.nombre}</th>
                  {valores.map((v, k) => celda(v === null ? '' : <>{f.f(v)}{!empate && f.f(v) === f.f(mejor) && <span class="solo-lector"> (mejor)</span>}</>, columnas[k].id, v !== null && !empate && f.f(v) === f.f(mejor)))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p class="nota">En negrita, el mejor valor de cada fila.</p>
    </div>
  )
}
