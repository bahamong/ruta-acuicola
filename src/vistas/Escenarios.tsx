import { useEffect, useRef } from 'preact/hooks'
import {
  borrarEscenario, cambiar, crearEscenario, guardarEscenario, seleccionar, usar, type Calculado,
} from '../estado/almacen'
import { describirEscenario, type Escenario } from '../motor/escenarios'
import { acopios, estaciones, mercados } from '../motor/red'
import { PRECISION } from '../motor/precision'
import type { Red } from '../motor/tipos'
import { Deslizador } from '../ui/Campo'
import { Cuentas } from '../ui/Cuentas'
import { Escenario2D } from '../ui/Escenario2D'
import { cambioDinero, corto, dinero, entero, nombreDe, porciento } from '../ui/formato'
import { Icono } from '../ui/Icono'
import { Inspector } from '../ui/Inspector'
import { Letrero } from '../ui/Letrero'

export default function Escenarios() {
  const { red, base, escenarios, planes, sel, activo } = {
    red: usar((e) => e.red),
    base: usar((e) => e.base),
    escenarios: usar((e) => e.escenarios),
    planes: usar((e) => e.planes),
    sel: usar((e) => e.seleccion),
    activo: usar((e) => e.activo),
  }
  const esc = escenarios.find((e) => e.id === activo)
  const suyo = esc && planes[esc.id]
  const listo = !!suyo && suyo.escenario === esc && suyo.origen === red
  const visible: Calculado | null = suyo ?? base
  const panel = useRef<HTMLElement>(null)
  useEffect(() => panel.current?.scrollTo(0, 0), [activo])

  if (!base || !visible) return <div class="vacio" role="status">Calculando el plan de partida…</div>
  return (
    <div class="puesto">
      <Escenario2D c={visible} />
      <aside class={`panel ${esc && !listo ? 'en-espera' : ''}`} ref={panel} aria-label="Escenarios">
        {sel ? <Inspector c={visible} soloLectura /> : esc ? (
          <Editor key={esc.id} esc={esc} red={red} base={base} suyo={suyo} listo={listo} />
        ) : (
          <Comparador />
        )}
      </aside>
    </div>
  )
}

function Comparador() {
  const red = usar((e) => e.red)
  const base = usar((e) => e.base)!
  const escenarios = usar((e) => e.escenarios)
  const planes = usar((e) => e.planes)
  const g0 = base.plan.cuentas.ganancia
  return (
    <>
      <header class="panel-titulo">
        <h2>¿Qué pasaría si…?</h2>
        <p>Cada escenario vuelve a buscar el mejor plan con las nuevas condiciones y lo compara con el actual.</p>
      </header>
      <ul class="tarjetas">
        {escenarios.map((e) => {
          const r = planes[e.id]
          const listo = r?.escenario === e && r.origen === red
          const d = listo ? r.plan.cuentas.ganancia - g0 : 0
          return (
            <li key={e.id}>
              <button onClick={() => { cambiar({ activo: e.id }); seleccionar(null) }}>
                <strong>{e.nombre}</strong>
                <span>{describirEscenario(red, e).join('. ') || 'Sin cambios todavía'}</span>
                <span class={`delta ${!listo || Math.abs(d) < PRECISION * Math.abs(g0) ? '' : d < 0 ? 'baja' : 'sube'}`}>
                  {!listo ? 'Calculando…' : Math.abs(d) < PRECISION * Math.abs(g0) ? 'Casi igual' : cambioDinero(d)}
                  {listo && <small>Atiende {porciento(r.plan.pedido ? r.plan.entregado / r.plan.pedido : 1)} de los pedidos</small>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {!escenarios.length && <p class="nota">No hay escenarios. Crea uno para probar un cambio sin tocar tus datos.</p>}
      <div class="acciones">
        <button class="boton principal" disabled={escenarios.length >= 12} onClick={() => crearEscenario()}><Icono n="mas" t={18} /> Crear escenario</button>
      </div>
    </>
  )
}

function Editor({ esc, red, base, suyo, listo }: { esc: Escenario; red: Red; base: Calculado; suyo?: Calculado; listo: boolean }) {
  const poner = (parte: Partial<Escenario>) => guardarEscenario({ ...esc, ...parte })
  const nombre = (id: string) => nombreDe(red, id)
  const quitar = (id: string) => {
    const { [id]: _, ...calidad } = esc.calidad
    poner({ calidad })
  }
  const usadas = [...new Set(base.plan.envios.map((e) => e.ruta))].filter((r) => !esc.rutasCerradas.includes(r))
  const activos = [...estaciones(red), ...acopios(red), ...mercados(red)].filter((n) => !esc.nodosFuera.includes(n.id))
  return (
    <>
      <button class="volver" onClick={() => cambiar({ activo: null })}><Icono n="atras" t={18} /> Todos los escenarios</button>
      {suyo && <Letrero c={suyo} titulo={esc.nombre} obra espera={!listo} />}
      {suyo && <Impacto base={base} suyo={suyo} />}
      <h3>Condiciones</h3>
      <div class="campo">
        <label for="esc-nombre">Nombre</label>
        <span class="campo-caja">
          <input id="esc-nombre" value={esc.nombre} maxLength={60} autocomplete="off" onChange={(e) => poner({ nombre: e.currentTarget.value.trim() || 'Escenario' })} />
        </span>
      </div>
      <Deslizador etiqueta="Combustible" min={-30} max={150} valor={esc.combustible} alCambiar={(combustible) => poner({ combustible })} />
      <Deslizador etiqueta="Pedidos" min={-50} max={150} valor={esc.demanda} alCambiar={(demanda) => poner({ demanda })} />
      <Deslizador etiqueta="Precio de venta" min={-30} max={30} paso={1} valor={esc.precio} alCambiar={(precio) => poner({ precio })} />
      <label class="interruptor">
        <input type="checkbox" checked={esc.sinPasoEntreDepartamentos} onChange={(e) => poner({ sinPasoEntreDepartamentos: e.currentTarget.checked })} />
        <span>Sin paso entre departamentos<small>Como cuando se cierra la vía Bogotá–Villavicencio</small></span>
      </label>

      <Selector etiqueta="Cerrar una ruta" vacio="Elige una ruta en uso" opciones={usadas.map((r) => [r, r.split('>').map((x) => corto(nombre(x))).join(' a ')])} alElegir={(r) => poner({ rutasCerradas: [...esc.rutasCerradas, r] })} />
      <Fichas de={esc.rutasCerradas.map((r) => [r, r.split('>').map((x) => corto(nombre(x))).join(' a ')])} alQuitar={(r) => poner({ rutasCerradas: esc.rutasCerradas.filter((x) => x !== r) })} />

      <Selector etiqueta="Dejar un lugar sin operar" vacio="Elige un lugar" opciones={activos.map((n) => [n.id, n.nombre])} alElegir={(id) => poner({ nodosFuera: [...esc.nodosFuera, id] })} />
      <Fichas de={esc.nodosFuera.map((id) => [id, nombre(id)])} alQuitar={(id) => poner({ nodosFuera: esc.nodosFuera.filter((x) => x !== id) })} />

      <Selector etiqueta="Bajar la calidad de un acopio al 60 %" vacio="Elige un acopio" opciones={acopios(red).filter((a) => !(a.id in esc.calidad)).map((a) => [a.id, a.nombre])} alElegir={(id) => poner({ calidad: { ...esc.calidad, [id]: 0.6 } })} />
      <Fichas de={Object.keys(esc.calidad).map((id) => [id, `${nombre(id)}, ${porciento(esc.calidad[id])}`])} alQuitar={quitar} />

      <div class="acciones">
        <button class="boton" onClick={() => crearEscenario(esc)}>Duplicar</button>
        <button class="boton" onClick={() => borrarEscenario(esc.id)}><Icono n="borrar" t={18} /> Eliminar</button>
      </div>
    </>
  )
}

function Impacto({ base, suyo }: { base: Calculado; suyo: Calculado }) {
  const [a, b] = [base.plan, suyo.plan]
  const d = b.cuentas.ganancia - a.cuentas.ganancia
  const igual = Math.abs(d) < PRECISION * Math.abs(a.cuentas.ganancia)
  const abre = (p: typeof a) => new Set(p.acopios.map((u) => u.acopio)).size
  const fila = (n: string, x: string, y: string) => <tr key={n}><th scope="row">{n}</th><td class="num">{x}</td><td class="num">{y}</td></tr>
  return (
    <>
      <p class="impacto">
        {igual ? 'La ganancia queda casi igual: la red absorbe el cambio.' : <>La ganancia {d < 0 ? 'baja' : 'sube'} <b>{dinero(Math.abs(d))}</b>{a.cuentas.ganancia > 0 && ` (${porciento(Math.abs(d / a.cuentas.ganancia), 1)})`}.</>}
      </p>
      <table class="comparar">
        <thead><tr><th /><th scope="col" class="num">Hoy</th><th scope="col" class="num">Escenario</th></tr></thead>
        <tbody>
          {fila('Ganancia', dinero(a.cuentas.ganancia), dinero(b.cuentas.ganancia))}
          {fila('Pedidos atendidos', porciento(a.pedido ? a.entregado / a.pedido : 1), porciento(b.pedido ? b.entregado / b.pedido : 1))}
          {fila('Transporte', dinero(a.cuentas.transporte), dinero(b.cuentas.transporte))}
          {fila('Acopios abiertos', entero(abre(a)), entero(abre(b)))}
          {fila('Recorrido', `${entero(a.km)} km`, `${entero(b.km)} km`)}
        </tbody>
      </table>
      <details>
        <summary>Ver las cuentas del escenario</summary>
        <Cuentas c={b.cuentas} />
      </details>
    </>
  )
}

function Selector({ etiqueta, vacio, opciones, alElegir }: { etiqueta: string; vacio: string; opciones: string[][]; alElegir: (v: string) => void }) {
  return (
    <label class="campo">
      <span class="campo-etiqueta">{etiqueta}</span>
      <select
        value=""
        onChange={(e) => {
          if (e.currentTarget.value) alElegir(e.currentTarget.value)
          e.currentTarget.value = ''
        }}
      >
        <option value="">{vacio}</option>
        {opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  )
}
function Fichas({ de, alQuitar }: { de: string[][]; alQuitar: (v: string) => void }) {
  if (!de.length) return null
  return (
    <ul class="fichas">
      {de.map(([v, t]) => <li key={v}>{t}<button aria-label={`Quitar ${t}`} onClick={() => alQuitar(v)}><Icono n="cerrar" t={14} /></button></li>)}
    </ul>
  )
}
