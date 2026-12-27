import { estimar } from '../calculo/cliente'
import { cambiarParametros, irA } from '../estado/almacen'
import type { Red } from '../motor/tipos'
import { Bloque, useCalculo } from '../ui/Bloque'
import { decimal, dinero, entero, porciento } from '../ui/formato'
import { Curva } from '../ui/graficos'

/** COP por kg de CO₂ con los que se prueba a decidir. */
const PRECIOS = [0, 500, 1000, 2000, 4000, 7000, 11_000, 16_000]

export function Emisiones({ red }: { red: Red }) {
  const actual = red.parametros.precioCo2
  const precios = PRECIOS.includes(actual) ? PRECIOS : [...PRECIOS, actual].sort((a, b) => a - b)
  const r = useCalculo('emisiones', [red], async () => {
    const e = await estimar(precios.map((precioCo2) => ({ ...red, parametros: { ...red.parametros, precioCo2 } })), 'emisiones')
    return e.map((x, i) => ({ precio: precios[i], ganancia: x.ganancia, co2: x.co2 / 1000 }))
  })
  return (
    <div class="bloques">
      <Bloque titulo="Ganancia frente a emisiones" texto="Cada punto es el mejor plan posible con esas emisiones. Hacia la izquierda se contamina menos." carga={r}>
        {(p) => (
          <Curva
            puntos={[...p].reverse().map((x) => ({ x: x.co2, y: x.ganancia }))}
            fx={(x) => `${decimal(x)} t`}
            fy={dinero}
            ejeX="emisiones de CO₂"
            titulo="Ganancia según las emisiones de CO₂"
            clase="estacion"
          />
        )}
      </Bloque>
      <Bloque titulo="Cuánto pesa el CO₂ al decidir" texto="El plan trata cada kg de CO₂ como si costara este precio. No se resta de la ganancia: solo cambia qué rutas prefiere." carga={r}>
        {(p) => {
          const [hoy] = p
          return (
            <table class="comparar emisiones">
              <thead><tr><th scope="col">Precio por kg</th><th scope="col" class="num">CO₂</th><th scope="col" class="num">Ganancia</th><th><span class="solo-lector">Elegir</span></th></tr></thead>
              <tbody>
                {p.map((x) => (
                  <tr key={x.precio}>
                    <th scope="row">{x.precio ? `$${entero(x.precio)}` : 'No cuenta'}</th>
                    <td class="num">{decimal(x.co2)} t{x.co2 < hoy.co2 * 0.9995 && <small>−{porciento(1 - x.co2 / hoy.co2, 1)}</small>}</td>
                    <td class="num">{dinero(x.ganancia)}{hoy.ganancia - x.ganancia > 10_000 && <small>−{dinero(hoy.ganancia - x.ganancia)}</small>}</td>
                    <td class="num">
                      {x.precio === actual ? <b>En uso</b> : (
                        <button class="boton" aria-label={`Usar ${x.precio ? `$${entero(x.precio)} por kg` : 'el plan sin precio de CO₂'}`} onClick={() => { cambiarParametros({ precioCo2: x.precio }); irA('plan') }}>Usar</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }}
      </Bloque>
      <p class="nota">Son estimaciones que admiten acopios abiertos a medias: la ganancia sale un poco mayor que la del plan. Al usar un precio se calcula el plan completo.</p>
    </div>
  )
}
