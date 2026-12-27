import type { Cuentas as Datos } from '../motor/tipos'
import { dinero } from './formato'

const PARTIDAS: [keyof Datos, string][] = [
  ['compra', 'Compra del pescado'],
  ['transporte', 'Transporte'],
  ['operacion', 'Operar acopios'],
  ['almacen', 'Guardar producto'],
  ['multas', 'Multas'],
]

/** De las ventas a la ganancia, restando cada costo. */
export function Cuentas({ c }: { c: Datos }) {
  const total = Math.max(c.ventas, 1)
  let queda = c.ventas
  const fila = (k: string, nombre: string, valor: number, desde: number, clase: string) => (
    <tr key={k} class={clase}>
      <th scope="row">{nombre}</th>
      <td class="cascada" aria-hidden="true">
        <i style={{ left: `${(Math.max(0, desde) / total) * 100}%`, width: `${(Math.abs(valor) / total) * 100}%` }} />
      </td>
      <td class="num">{dinero(valor)}</td>
    </tr>
  )
  return (
    <table class="cuentas">
      <caption class="solo-lector">De las ventas a la ganancia</caption>
      <tbody>
        {fila('ventas', 'Ventas', c.ventas, 0, 'entra')}
        {PARTIDAS.filter(([k]) => c[k] > 0).map(([k, n]) => {
          queda -= c[k]
          return fila(k, n, -c[k], queda, 'sale')
        })}
        {fila('ganancia', 'Ganancia', c.ganancia, 0, 'final')}
      </tbody>
    </table>
  )
}
