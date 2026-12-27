import { useEffect, useRef, useState } from 'preact/hooks'
import { catalogo } from '../datos/nacional'
import {
  borrarEscenario, cambiar, crearEscenario, guardarEscenario, seleccionar, usar, type Calculado,
} from '../estado/almacen'
import { compararPlanes } from '../motor/analisis'
import { nombreDepto } from '../motor/catalogo'
import type { Escenario } from '../motor/escenarios'
import { acopios } from '../motor/red'
import type { Red } from '../motor/tipos'
import { Deslizador } from '../ui/Campo'
import { Comparacion } from '../ui/Comparacion'
import { Cuentas } from '../ui/Cuentas'
import { Elegir } from '../ui/Elegir'
import { Escenario2D } from '../ui/Escenario2D'
import { cambioDinero, corto, decimal, describir, dinero, entero, municipioDe, nombreDe, porciento, TIPO } from '../ui/formato'
import { Icono } from '../ui/Icono'
import { Inspector } from '../ui/Inspector'
import { Letrero } from '../ui/Letrero'

export default function Escenarios() {
  const comparados = usar((e) => e.comparados)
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
  if (comparados) return <Comparacion ids={comparados} />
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
  const [marcados, setMarcados] = useState<string[]>([])
  const elegidos = marcados.filter((id) => escenarios.some((e) => e.id === id))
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
          const { d, igual } = listo ? compararPlanes(base.plan, r.plan) : { d: 0, igual: false }
          return (
            <li key={e.id}>
              <input
                type="checkbox"
                aria-label={`Comparar ${e.nombre}`}
                checked={elegidos.includes(e.id)}
                disabled={elegidos.length >= 4 && !elegidos.includes(e.id)}
                onChange={(x) => setMarcados(x.currentTarget.checked ? [...elegidos, e.id] : elegidos.filter((y) => y !== e.id))}
              />
              <button onClick={() => { cambiar({ activo: e.id }); seleccionar(null) }}>
                <strong>{e.nombre}</strong>
                <span>{describir(red, e).join('. ') || 'Sin cambios todavía'}</span>
                <span class={`delta ${!listo || igual ? '' : d < 0 ? 'baja' : 'sube'}`}>
                  {!listo ? 'Calculando…' : igual ? 'Casi igual' : cambioDinero(d)}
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
        <button class="boton" disabled={!elegidos.length} onClick={() => { seleccionar(null); cambiar({ comparados: elegidos }) }}>
          {elegidos.length ? `Comparar ${elegidos.length} con hoy` : 'Marca hasta 4 para comparar'}
        </button>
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
  const usadas = () => [...new Set(base.plan.envios.map((e) => e.ruta))].filter((r) => !esc.rutasCerradas.includes(r))
  const ruta = (r: string) => r.split('>').map((x) => corto(nombre(x))).join(' a ')
  const c = catalogo()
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
      <Elegir
        etiqueta="Cerrar el paso por un municipio"
        ejemplo="Por ejemplo, Guayabetal"
        opciones={() => c.mun.codigo.map((id, i) => ({ id, texto: c.mun.nombre[i], detalle: nombreDepto(c, i) })).filter((o) => !esc.pasosCerrados.includes(o.id))}
        alElegir={(id) => poner({ pasosCerrados: [...esc.pasosCerrados, id] })}
      />
      <Fichas de={esc.pasosCerrados.map((id) => [id, municipioDe(id)])} alQuitar={(id) => poner({ pasosCerrados: esc.pasosCerrados.filter((x) => x !== id) })} />

      <Elegir etiqueta="Dejar un lugar sin operar" ejemplo="Una granja, un acopio o un mercado" opciones={() => red.nodos.filter((n) => !esc.nodosFuera.includes(n.id)).map((n) => ({ id: n.id, texto: n.nombre, detalle: TIPO[n.tipo] }))} alElegir={(id) => poner({ nodosFuera: [...esc.nodosFuera, id] })} />
      <Fichas de={esc.nodosFuera.map((id) => [id, nombre(id)])} alQuitar={(id) => poner({ nodosFuera: esc.nodosFuera.filter((x) => x !== id) })} />

      <Elegir etiqueta="Cerrar una ruta en uso" ejemplo="Escribe de dónde sale o a dónde llega" opciones={() => usadas().map((id) => ({ id, texto: ruta(id) }))} alElegir={(r) => poner({ rutasCerradas: [...esc.rutasCerradas, r] })} />
      <Fichas de={esc.rutasCerradas.map((r) => [r, ruta(r)])} alQuitar={(r) => poner({ rutasCerradas: esc.rutasCerradas.filter((x) => x !== r) })} />

      <Elegir etiqueta="Bajar la calidad de un acopio al 60 %" ejemplo="Escribe un acopio" opciones={() => acopios(red).filter((a) => !(a.id in esc.calidad)).map((a) => ({ id: a.id, texto: a.nombre, detalle: a.municipio }))} alElegir={(id) => poner({ calidad: { ...esc.calidad, [id]: 0.6 } })} />
      <Fichas de={Object.keys(esc.calidad).map((id) => [id, `${nombre(id)}, ${porciento(esc.calidad[id])}`])} alQuitar={quitar} />

      <label class="interruptor">
        <input type="checkbox" checked={esc.sinPasoEntreDepartamentos} onChange={(e) => poner({ sinPasoEntreDepartamentos: e.currentTarget.checked })} />
        <span>Sin paso entre departamentos<small>Cada departamento se abastece solo con lo suyo</small></span>
      </label>

      <div class="acciones">
        <button class="boton" onClick={() => crearEscenario({ ...esc, nombre: `${esc.nombre} (copia)` })}>Duplicar</button>
        <button class="boton" onClick={() => borrarEscenario(esc.id)}><Icono n="borrar" t={18} /> Eliminar</button>
      </div>
    </>
  )
}

function Impacto({ base, suyo }: { base: Calculado; suyo: Calculado }) {
  const [a, b] = [base.plan, suyo.plan]
  const { d, igual } = compararPlanes(a, b)
  const abre = (p: typeof a) => new Set(p.acopios.map((u) => u.acopio)).size
  const fila = (n: string, x: string, y: string) => <tr key={n}><th scope="row">{n}</th><td class="num">{x}</td><td class="num">{y}</td></tr>
  return (
    <>
      <p class="impacto">
        {igual ? 'La ganancia queda casi igual: la diferencia es menor que la precisión del cálculo.' : <>La ganancia {d < 0 ? 'baja' : 'sube'} <b>{dinero(Math.abs(d))}</b>{a.cuentas.ganancia > 0 && ` (${porciento(Math.abs(d / a.cuentas.ganancia), 1)})`}.</>}
      </p>
      <table class="comparar">
        <thead><tr><th /><th scope="col" class="num">Hoy</th><th scope="col" class="num">Escenario</th></tr></thead>
        <tbody>
          {fila('Ganancia', dinero(a.cuentas.ganancia), dinero(b.cuentas.ganancia))}
          {fila('Pedidos atendidos', porciento(a.pedido ? a.entregado / a.pedido : 1), porciento(b.pedido ? b.entregado / b.pedido : 1))}
          {fila('Transporte', dinero(a.cuentas.transporte), dinero(b.cuentas.transporte))}
          {fila('Acopios abiertos', entero(abre(a)), entero(abre(b)))}
          {fila('Recorrido', `${entero(a.km)} km`, `${entero(b.km)} km`)}
          {fila('CO₂', `${decimal(a.co2 / 1000)} t`, `${decimal(b.co2 / 1000)} t`)}
        </tbody>
      </table>
      <details>
        <summary>Ver las cuentas del escenario</summary>
        <Cuentas c={b.cuentas} />
      </details>
    </>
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
