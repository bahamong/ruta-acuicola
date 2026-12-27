import { useState } from 'preact/hooks'
import { estimar, pedirInversiones } from '../calculo/cliente'
import { cambiarRed, irA, recordar, seleccionar } from '../estado/almacen'
import { aplicarInversion, type Inversion as Cambio } from '../motor/inversion'
import type { Red } from '../motor/tipos'
import { Bloque, useCalculo } from '../ui/Bloque'
import { Campo } from '../ui/Campo'
import { corto, dinero, entero, nombreDe, plural } from '../ui/formato'

const M = 1e6
const CLAVE = 'ruta-acuicola-inversion'
const TIPO = {
  ampliar: { titulo: 'Ampliar un acopio', texto: 'Más cupo donde hoy se llena.', vacio: 'Ningún acopio está tan lleno como para que ampliarlo dé más ganancia.' },
  abrir: { titulo: 'Abrir un acopio nuevo', texto: 'En municipios que producen o piden mucho y no tienen acopio.', vacio: 'No hay un municipio donde un acopio nuevo pague su operación.' },
  producir: { titulo: 'Producir más', texto: 'Más cosecha en granjas que ya venden todo lo que sacan.', vacio: 'La red no necesita más cosecha: hoy sobra pescado.' },
}
/** Días que tarda en recuperarse, escritos como se dirían. */
function plazo(dias: number) {
  if (dias < 60) return plural(Math.ceil(dias), 'día', 'días')
  const meses = Math.round(dias / 30.4)
  return meses < 24 ? `${meses} meses` : `${entero(meses / 12)} años`
}

export function Inversion({ red }: { red: Red }) {
  const [t, setT] = useState(10)
  const [costos, setCostos] = useState<{ acopio?: number; cosecha?: number }>(() => {
    try {
      return JSON.parse(recordar.leer(CLAVE) ?? '{}')
    } catch {
      return {}
    }
  })
  const poner = (k: keyof typeof costos) => (v?: number) => {
    const n = { ...costos, [k]: v }
    setCostos(n)
    recordar.poner(CLAVE, JSON.stringify(n))
  }
  const r = useCalculo('inversion', [red, t], async () => {
    const cambios = await pedirInversiones(red, t, 'inversion')
    const [hoy, ...con] = await estimar([red, ...cambios.map((c) => aplicarInversion(red, c))], 'inversion')
    return cambios
      .map((c, i) => ({ c, gana: (con[i].ganancia - hoy.ganancia) / red.parametros.dias }))
      .filter((x) => x.gana > 1000)
      .sort((a, b) => b.gana - a.gana)
  })
  const aplicar = (c: Cambio) => {
    cambiarRed(aplicarInversion(red, c), c.tipo === 'abrir' ? `${c.nuevo!.nombre} se agregó.` : `${nombreDe(red, c.lugar)} creció ${c.toneladas} t al día.`)
    irA('plan')
    setTimeout(() => seleccionar({ tipo: 'nodo', id: c.lugar }), 60)
  }
  return (
    <>
      <div class="inversion-datos">
        <div>
          <span id="cuanto" class="campo-etiqueta">Cuánto crecer</span>
          <div class="segmentos" role="group" aria-labelledby="cuanto">
            {[2, 5, 10, 20].map((n) => <button key={n} aria-pressed={n === t} onClick={() => setT(n)}>{n} t al día</button>)}
          </div>
        </div>
        <Campo etiqueta="Cuesta cada t/día de acopio" unidad="M COP" escala={1 / M} valor={costos.acopio} automatico="Tu cotización" alCambiar={poner('acopio')} />
        <Campo etiqueta="Cuesta cada t/día de cosecha" unidad="M COP" escala={1 / M} valor={costos.cosecha} automatico="Tu cotización" alCambiar={poner('cosecha')} />
      </div>
      <p class="nota">Escribe lo que te costaría cada tonelada diaria y verás en cuánto se recupera. No hay un precio público que sirva para todo el país.</p>
      <div class="bloques inversion">
        {(Object.keys(TIPO) as (keyof typeof TIPO)[]).map((k) => (
          <Bloque key={k} titulo={TIPO[k].titulo} texto={TIPO[k].texto} carga={r}>
            {(todas) => {
              const filas = todas.filter((x) => x.c.tipo === k)
              const costo = k === 'producir' ? costos.cosecha : costos.acopio
              if (!filas.length) return <p class="nota">{TIPO[k].vacio}</p>
              return (
                <ul class="opciones">
                  {filas.map(({ c, gana }) => (
                    <li key={c.lugar}>
                      <span>
                        <strong>{c.nuevo ? c.nuevo.municipio : corto(nombreDe(red, c.lugar))}</strong>
                        {costo !== undefined && <small>Se recupera en {plazo((costo * c.toneladas) / gana)}</small>}
                      </span>
                      <span class="num sube">+{dinero(gana)}<small>al día</small></span>
                      <button class="boton" aria-label={`Aplicar en ${c.nuevo ? c.nuevo.municipio : nombreDe(red, c.lugar)}`} onClick={() => aplicar(c)}>Aplicar</button>
                    </li>
                  ))}
                </ul>
              )
            }}
          </Bloque>
        ))}
      </div>
      <p class="nota">La ganancia es la que sumaría cada opción por separado. Dos a la vez no siempre suman las dos: aplica una y vuelve a mirar.</p>
    </>
  )
}
