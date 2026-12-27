import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { Cancelado, cancelar, estimar, pedirCapacidad, pedirGenetico } from '../calculo/cliente'
import { irA, seleccionar, usar, type Calculado } from '../estado/almacen'
import { diasAlAzar, palancas, percentil, sinCadaPieza } from '../motor/analisis'
import { aplicarEscenario, escenarioVacio } from '../motor/escenarios'
import type { Red } from '../motor/tipos'
import { corto, decimal, dinero, entero, nombreDe, porciento } from '../ui/formato'
import { Barras, Curva, Histograma } from '../ui/graficos'

type Carga<T> = { datos?: T; error?: string }

/** Corre un cálculo al cambiar `clave` y lo cancela al salir. */
function useCalculo<T>(grupo: string, clave: unknown[], f: () => Promise<T>): Carga<T> {
  const [r, setR] = useState<Carga<T>>({})
  useEffect(() => {
    let vale = true
    setR({})
    f().then(
      (datos) => vale && setR({ datos }),
      (e: Error) => vale && !(e instanceof Cancelado) && setR({ error: e.message }),
    )
    return () => {
      vale = false
      cancelar(grupo)
    }
  }, clave)
  return r
}

function Bloque<T>({ titulo, texto, carga, children, ancho }: {
  titulo: string
  texto: string
  carga: Carga<T>
  children: (d: T) => ComponentChildren
  ancho?: boolean
}) {
  return (
    <section class={`bloque ${ancho ? 'ancho' : ''}`} aria-busy={!carga.datos && !carga.error}>
      <h2>{titulo}</h2>
      <p>{texto}</p>
      {carga.error ? <p class="error" role="alert">{carga.error}</p> : carga.datos === undefined ? <div class="espera" role="status">Calculando…</div> : children(carga.datos)}
    </section>
  )
}

export default function Analisis() {
  const base = usar((e) => e.base)
  const red = usar((e) => e.red)
  if (!base || base.red !== red) return <div class="vacio" role="status">Actualizando el plan antes de analizarlo…</div>
  return (
    <div class="pagina">
      <header class="pagina-titulo">
        <h1>Qué tan firme es el plan</h1>
        <p>Cientos de variantes del plan, calculadas en tu equipo. Para ir rápido admiten fracciones de viaje, así que muestran tendencias y no cuentas exactas.</p>
      </header>
      <div class="bloques">
        <Capacidad red={red} />
        <Criticos c={base} />
        <Palancas red={red} />
        <Barrido red={red} />
        <Azar red={red} />
        <Metodos c={base} />
      </div>
    </div>
  )
}

function Criticos({ c }: { c: Calculado }) {
  const r = useCalculo('criticos', [c], async () => {
    const piezas = sinCadaPieza(c.red, c.plan, (id) => corto(nombreDe(c.red, id)))
    const [g0, ...g] = await estimar([c.red, ...piezas.map((p) => p.red)], 'criticos')
    return piezas.map((p, i) => ({ id: p.id, nombre: p.nombre, valor: Math.min(0, g[i] - g0) })).sort((a, b) => a.valor - b.valor).slice(0, 10)
  })
  return (
    <Bloque titulo="Qué duele más perder" texto="Cuánto cae la ganancia si falla cada estación, acopio o ruta en uso, después de reorganizar todo lo demás." carga={r}>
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
    const [g0, ...g] = await estimar([red, ...l.flatMap((x) => [x.baja, x.sube])], 'palancas')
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
  const xs = useMemo(() => Array.from({ length: 21 }, (_, i) => de + ((a - de) * i) / 20), [v])
  const r = useCalculo('barrido', [red, v], async () => {
    const g = await estimar(xs.map((x) => aplicarEscenario(red, { ...escenarioVacio(), [v]: x })), 'barrido')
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

const DIAS_SIMULADOS = 240

function Azar({ red }: { red: Red }) {
  const r = useCalculo('azar', [red], async () => {
    const uno = { ...red, parametros: { ...red.parametros, dias: 1 } }
    return (await estimar(diasAlAzar(uno, DIAS_SIMULADOS), 'azar')).sort((a, b) => a - b)
  })
  return (
    <Bloque titulo="Si nada sale como se espera" texto={`${DIAS_SIMULADOS} días simulados en los que varían los pedidos, la cosecha y el precio, y algunas vías amanecen cerradas.`} carga={r}>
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
    cosecha: 'Después falta pescado: el límite es la cosecha de las estaciones.',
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

function Metodos({ c }: { c: Calculado }) {
  const unDia = c.red.parametros.dias === 1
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
        <p class="nota">La comparación está disponible al planear un solo día.</p>
      )}
    </Bloque>
  )
}
