import { useMemo, useState } from 'preact/hooks'
import { pedirCapacidad, pedirGenetico } from '../calculo/cliente'
import { irA, seleccionar, usar, type Calculado } from '../estado/almacen'
import { diasAlAzar, palancas, percentil, sinCadaPieza } from '../motor/analisis'
import { aplicarEscenario, escenarioVacio } from '../motor/escenarios'
import type { Red } from '../motor/tipos'
import { corto, decimal, dinero, entero, nombreDe, porciento } from '../ui/formato'
import { Bloque, ganancias, useCalculo } from '../ui/Bloque'
import { Barras, Curva, Histograma } from '../ui/graficos'
import { Emisiones } from './Emisiones'
import { Inversion } from './Inversion'

const PARTES = { riesgos: 'Riesgos', inversion: 'Inversión', emisiones: 'Emisiones' }
/** Con más lugares, cada cálculo tarda más: se prueban menos variantes. */
const esGrande = (red: Red) => red.nodos.length > 300

export default function Analisis() {
  const base = usar((e) => e.base)
  const red = usar((e) => e.red)
  const [parte, setParte] = useState<keyof typeof PARTES>('riesgos')
  if (!base || base.red !== red) return <div class="vacio" role="status">Actualizando el plan antes de analizarlo…</div>
  return (
    <div class="pagina">
      <header class="pagina-titulo">
        <h1>{{ riesgos: 'Qué tan firme es el plan', inversion: 'Dónde conviene invertir', emisiones: 'Ganar o contaminar menos' }[parte]}</h1>
        <p>{{
          riesgos: 'Decenas de variantes del plan, calculadas en tu equipo. Para ir rápido admiten fracciones de viaje y de acopio abierto: muestran tendencias y no cuentas exactas.',
          inversion: 'Prueba a ampliar cada acopio, abrir otros nuevos o producir más, reorganiza toda la red con cada cambio y ordena lo que más aporta.',
          emisiones: 'Cuánta ganancia se deja por cada tonelada de CO₂ que se evita con recorridos más cortos.',
        }[parte]}</p>
        <div class="segmentos grandes" role="group" aria-label="Qué analizar">
          {(Object.keys(PARTES) as (keyof typeof PARTES)[]).map((k) => <button key={k} aria-pressed={k === parte} onClick={() => setParte(k)}>{PARTES[k]}</button>)}
        </div>
      </header>
      {parte === 'inversion' && <Inversion red={red} />}
      {parte === 'emisiones' && <Emisiones red={red} />}
      {parte === 'riesgos' && (
        <div class="bloques">
          <Capacidad red={red} />
          <Criticos c={base} />
          <Palancas red={red} />
          <Barrido red={red} />
          <Azar red={red} />
          <Metodos c={base} />
        </div>
      )}
    </div>
  )
}

function Criticos({ c }: { c: Calculado }) {
  const r = useCalculo('criticos', [c], async () => {
    const piezas = sinCadaPieza(c.red, c.plan, (id) => corto(nombreDe(c.red, id)))
    const [g0, ...g] = await ganancias([c.red, ...piezas.map((p) => p.red)], 'criticos')
    return piezas.map((p, i) => ({ id: p.id, nombre: p.nombre, valor: Math.min(0, g[i] - g0) })).sort((a, b) => a.valor - b.valor).slice(0, 10)
  })
  return (
    <Bloque titulo="Qué duele más perder" texto="Cuánto cae la ganancia si falla una de las granjas, acopios o rutas que más producto mueven, después de reorganizar todo lo demás." carga={r}>
      {(filas) => (
        <Barras
          titulo="Pérdida de ganancia por pieza"
          f={dinero}
          filas={filas.map((x) => ({
            ...x,
            alPulsar: () => {
              irA('plan')
              // Tras el cambio de vista, que limpia la selección.
              setTimeout(() => seleccionar({ tipo: x.id.includes('>') ? 'ruta' : 'nodo', id: x.id }), 60)
            },
          }))}
        />
      )}
    </Bloque>
  )
}

function Palancas({ red }: { red: Red }) {
  const r = useCalculo('palancas', [red], async () => {
    const l = palancas(red)
    const [g0, ...g] = await ganancias([red, ...l.flatMap((x) => [x.baja, x.sube])], 'palancas')
    return l
      .map((x, i) => ({ id: x.id, nombre: x.nombre, valor: g[2 * i] - g0, otro: g[2 * i + 1] - g0 }))
      .sort((a, b) => Math.abs(b.valor) + Math.abs(b.otro) - Math.abs(a.valor) - Math.abs(a.otro))
  })
  return (
    <Bloque titulo="Qué mueve la ganancia" texto="Cuánto gana o pierde el plan cuando un dato baja o sube un 10 %." carga={r}>
      {(filas) => <Barras titulo="Efecto de un 10 % en cada dato" columnas={['Baja 10 %', 'Sube 10 %']} f={dinero} filas={filas} />}
    </Bloque>
  )
}

const VARIABLES = {
  combustible: { nombre: 'Combustible', de: -30, a: 150 },
  demanda: { nombre: 'Pedidos', de: -50, a: 150 },
  precio: { nombre: 'Precio de venta', de: -40, a: 40 },
} as const

function Barrido({ red }: { red: Red }) {
  const [v, setV] = useState<keyof typeof VARIABLES>('demanda')
  const { de, a, nombre } = VARIABLES[v]
  const N = esGrande(red) ? 10 : 20
  const xs = useMemo(() => Array.from({ length: N + 1 }, (_, i) => de + ((a - de) * i) / N), [v, N])
  const r = useCalculo('barrido', [red, v], async () => {
    const g = await ganancias(xs.map((x) => aplicarEscenario(red, { ...escenarioVacio(), [v]: x })), 'barrido')
    return xs.map((x, i) => ({ x, y: g[i] }))
  })
  const signo = (x: number) => `${x > 0 ? '+' : ''}${entero(x)} %`
  return (
    <Bloque titulo="Hasta dónde llega el efecto" texto="La ganancia al mover un solo dato, con el plan reorganizado en cada punto." carga={r}>
      {(puntos) => (
        <>
          <div class="segmentos" role="group" aria-label="Dato que cambia">
            {(Object.keys(VARIABLES) as (keyof typeof VARIABLES)[]).map((k) => (
              <button key={k} aria-pressed={k === v} onClick={() => setV(k)}>{VARIABLES[k].nombre}</button>
            ))}
          </div>
          <Curva puntos={puntos} fx={signo} fy={dinero} ejeX={nombre.toLowerCase()} titulo={`Ganancia según ${nombre.toLowerCase()}`} />
        </>
      )}
    </Bloque>
  )
}

function Azar({ red }: { red: Red }) {
  const cuantos = esGrande(red) ? 60 : 240
  const r = useCalculo('azar', [red], async () => {
    const uno = { ...red, parametros: { ...red.parametros, dias: 1 } }
    return (await ganancias(diasAlAzar(uno, cuantos), 'azar')).sort((a, b) => a - b)
  })
  return (
    <Bloque titulo="Si nada sale como se espera" texto={`${cuantos} días simulados en los que varían los pedidos, la cosecha y el precio, y algunas rutas amanecen cerradas.`} carga={r}>
      {(v) => {
        const [malo, medio, bueno] = [0.05, 0.5, 0.95].map((p) => percentil(v, p))
        return (
          <>
            <Histograma valores={v} f={dinero} marcasX={[{ v: malo, texto: 'Día malo' }, { v: medio, texto: 'Día típico' }, { v: bueno, texto: 'Día bueno' }]} />
            <p class="nota">9 de cada 10 días quedan entre {dinero(malo)} y {dinero(bueno)}.</p>
          </>
        )
      }}
    </Bloque>
  )
}

function Capacidad({ red }: { red: Red }) {
  const r = useCalculo('capacidad', [red], () => pedirCapacidad(red, 'capacidad'))
  const LIMITE = {
    cosecha: 'Después falta pescado: el límite es la cosecha de las granjas.',
    acopios: 'Después no caben más toneladas: el límite es la capacidad de los acopios.',
    rutas: 'Después no se puede llegar: el límite son las rutas disponibles.',
  }
  return (
    <Bloque titulo="Cuánto puede crecer" texto="Lo máximo que pueden subir todos los pedidos a la vez sin que nadie se quede corto." carga={r} ancho>
      {({ veces, limite }) => (
        <div class="en-fila">
          <p class="cifra">{veces >= 1 ? `+${porciento(veces - 1)}` : `${porciento(veces)} de los pedidos`}</p>
          <p>{veces < 1 && 'La red ya no alcanza para los pedidos actuales. '}{LIMITE[limite]}</p>
        </div>
      )}
    </Bloque>
  )
}

/** Más lugares son demasiadas rutas para que la evolución llegue a algo en pocos segundos. */
const MAX_GENETICO = 150
function Metodos({ c }: { c: Calculado }) {
  const unDia = c.red.parametros.dias === 1 && c.red.nodos.length <= MAX_GENETICO
  const r = useCalculo('genetico', [c], async () => (unDia ? pedirGenetico(c.red, 'genetico') : null))
  return (
    <Bloque titulo="Optimización exacta o evolución" texto="Un algoritmo genético cruza y muta planes durante 150 generaciones. La línea punteada es el plan que usa la aplicación." carga={r}>
      {(g) => g ? (
        <>
          <Curva
            puntos={g.historia.map((y, x) => ({ x, y }))}
            fx={entero}
            fy={dinero}
            ejeX="generación"
            titulo="Avance del algoritmo genético"
            clase="estacion"
            referencia={{ y: c.plan.cuentas.ganancia, texto: `Método exacto: ${dinero(c.plan.cuentas.ganancia)}` }}
          />
          <p class="nota">El genético llegó a {dinero(g.ganancia)} en {decimal(g.segundos)} s, {dinero(Math.max(0, c.plan.cuentas.ganancia - g.ganancia))} por debajo.</p>
        </>
      ) : (
        <p class="nota">La comparación está disponible al planear un solo día con hasta {MAX_GENETICO} lugares. Prueba con un departamento.</p>
      )}
    </Bloque>
  )
}
