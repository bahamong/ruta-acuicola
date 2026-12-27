import { planACsv } from '../datos/csv'
import { useState } from 'preact/hooks'
import { cambiarParametros, irA, seleccionar, usar, type Calculado } from '../estado/almacen'
import { acopios, mercados, nodoDe } from '../motor/red'
import { Cuentas } from '../ui/Cuentas'
import { Escenario2D } from '../ui/Escenario2D'
import { corto, decimal, descargar, DIAS, entero, plural, porciento, toneladas } from '../ui/formato'
import { Icono } from '../ui/Icono'
import { Inspector } from '../ui/Inspector'
import { Letrero } from '../ui/Letrero'

export function Plan() {
  const base = usar((e) => e.base)
  const red = usar((e) => e.red)
  const sel = usar((e) => e.seleccion)
  const abriendo = usar((e) => e.abriendo)
  if (!base || abriendo) return <div class="vacio" role="status">{abriendo ? 'Abriendo la red…' : `Calculando el plan de ${red.nodos.length} lugares…`}</div>
  // Mientras se recalcula, el mapa ya muestra los lugares nuevos.
  const espera = base.red !== red
  const c = espera ? { red, plan: base.plan } : base
  return (
    <div class="puesto">
      <Escenario2D c={{ ...c, plan: espera ? soloExistentes(c) : c.plan }} />
      <aside class={`panel ${espera ? 'en-espera' : ''}`} aria-label="Resumen del plan">
        {sel ? <Inspector c={c} /> : <Resumen c={base} espera={espera} />}
      </aside>
    </div>
  )
}

function soloExistentes({ red, plan }: Calculado) {
  return { ...plan, envios: plan.envios.filter((e) => e.dia < red.parametros.dias && e.ruta.split('>').every((x) => nodoDe(red, x))) }
}

function Resumen({ c, espera }: { c: Calculado; espera: boolean }) {
  const { red, plan } = c
  const p = red.parametros
  const semana = p.dias > 1
  const brecha = plan.cota > 0 ? (plan.cota - plan.cuentas.ganancia) / plan.cota : 0
  return (
    <>
      <Letrero c={c} espera={espera} titulo={semana ? `Plan de ${p.dias} días` : 'Plan del día'} />
      {red.ambito && (
        <p class="nota">Datos reales de producción, población, precios y vías. Lo que no se publica por municipio va estimado: <a href="#/modelo">mira de dónde sale cada cifra</a>.</p>
      )}
      <div class="fila-plazo">
        <span id="plazo">Planear</span>
        <div class="segmentos" role="group" aria-labelledby="plazo">
          <button aria-pressed={!semana} onClick={() => cambiarParametros({ dias: 1 })}>Un día</button>
          <button aria-pressed={semana} onClick={() => cambiarParametros({ dias: 7 })}>Una semana</button>
        </div>
      </div>
      {semana && espera && red.nodos.length > 700 && <p class="nota">Una semana de {entero(red.nodos.length)} lugares tarda cerca de medio minuto.</p>}
      <h3>De dónde sale la ganancia</h3>
      <Cuentas c={plan.cuentas} />
      <Faltantes c={c} />
      <Ocupacion c={c} />
      {semana && <Inventario c={c} />}
      <h3>En la carretera</h3>
      <dl class="datos">
        <div><dt>Viajes</dt><dd>{entero(Math.ceil(plan.viajes))}</dd></div>
        <div><dt>Recorrido</dt><dd>{entero(plan.km)} km</dd></div>
        <div><dt>CO₂</dt><dd>{decimal(plan.co2 / 1000)} t</dd></div>
        <div><dt>Se pierde</dt><dd>{toneladas(plan.comprado - plan.entregado)}</dd></div>
      </dl>
      <div class="acciones">
        <button class="boton" onClick={() => descargar('plan-de-despacho.csv', planACsv(red, plan), 'text/csv')}><Icono n="descargar" t={18} /> Despachos en CSV</button>
        <button class="boton" onClick={() => irA('informe')}><Icono n="imprimir" t={18} /> Informe</button>
      </div>
      <p class="nota">
        {brecha < 0.0005 ? 'No existe un plan mejor para estos datos.' : `Ningún plan posible gana más de un ${porciento(brecha, 1)} por encima de este.`}{' '}
        Calculado en {plan.segundos < 0.1 ? 'menos de una décima de segundo' : `${decimal(plan.segundos)} s`}.
      </p>
    </>
  )
}

function Faltantes({ c }: { c: Calculado }) {
  const { red, plan } = c
  const filas = Object.entries(plan.faltante).sort((a, b) => b[1] - a[1])
  if (!filas.length) return null
  const pide = new Map(mercados(red).map((m) => [m.id, m]))
  return (
    <>
      <h3>Dónde falta pescado</h3>
      <ul class="ocupacion faltantes">
        {filas.slice(0, 5).map(([id, t]) => (
          <li key={id}>
            <button onClick={() => seleccionar({ tipo: 'nodo', id })}>
              <span>{pide.get(id)?.nombre}</span>
              <span class="num">Faltan {toneladas(t)}</span>
            </button>
          </li>
        ))}
      </ul>
      {filas.length > 5 && <p class="nota">Y otros {plural(filas.length - 5, 'mercado', 'mercados')} con menos.</p>}
    </>
  )
}

const VISIBLES = 8
function Ocupacion({ c }: { c: Calculado }) {
  const { red, plan } = c
  const dias = red.parametros.dias
  const filas = acopios(red)
    .map((a) => ({ a, recibe: plan.acopios.filter((u) => u.acopio === a.id).reduce((s, u) => s + u.recibe, 0) }))
    .sort((x, y) => y.recibe / y.a.capacidad - x.recibe / x.a.capacidad)
  const abiertos = filas.filter((f) => f.recibe > 0)
  const cerrados = filas.filter((f) => f.recibe === 0)
  const [todos, setTodos] = useState(false)
  return (
    <>
      <h3>{abiertos.length} de {filas.length} acopios en uso</h3>
      <ul class="ocupacion">
        {abiertos.slice(0, todos ? undefined : VISIBLES).map(({ a, recibe }) => {
          const uso = recibe / (a.capacidad * dias)
          return (
            <li key={a.id}>
              <button onClick={() => seleccionar({ tipo: 'nodo', id: a.id })}>
                <span>{corto(a.nombre)}</span>
                <span class="medidor"><i style={{ width: `${Math.min(100, uso * 100)}%` }} /></span>
                <span class="num">{uso > 0.97 ? 'Lleno' : porciento(uso)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {abiertos.length > VISIBLES && <button class="enlace" onClick={() => setTodos(!todos)}>{todos ? 'Ver menos' : `Ver los ${abiertos.length} en uso`}</button>}
      {cerrados.length > 0 && <p class="nota">Sin usar en este plan: {lista(cerrados.length > 5 ? [...cerrados.slice(0, 4).map((f) => corto(f.a.nombre)), `${cerrados.length - 4} más`] : cerrados.map((f) => corto(f.a.nombre)))}.</p>}
    </>
  )
}
const lista = (x: string[]) => new Intl.ListFormat('es').format(x)

function Inventario({ c }: { c: Calculado }) {
  const { red, plan } = c
  const noches = Array.from({ length: red.parametros.dias }, (_, d) =>
    plan.acopios.filter((u) => u.dia === d).reduce((s, u) => s + u.guarda, 0),
  )
  const conStock = noches.map((t, d) => ({ t, d })).filter((x) => x.t > 0.5)
  return (
    <>
      <h3>Producto guardado</h3>
      {conStock.length ? (
        <ul class="simple">
          {conStock.map((x) => <li key={x.d}>{DIAS[x.d]} en la noche <b>{toneladas(x.t)}</b></li>)}
        </ul>
      ) : (
        <p class="nota">No hace falta guardar producto de un día para otro.</p>
      )}
      <p class="nota">{plural(red.parametros.ritmoCosecha.slice(0, red.parametros.dias).filter((r) => r === 0).length, 'día', 'días')} sin cosecha en el plan.</p>
    </>
  )
}
