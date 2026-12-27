import { useMemo, useState } from 'preact/hooks'
import { ajustarRuta, borrarNodo, cambiar, crearEscenario, editarNodo, irA, seleccionar, usar, type Calculado } from '../estado/almacen'
import { cadenasHacia } from '../motor/cadenas'
import { kmAutomatico, nodoDe, rutaEntre } from '../motor/red'
import type { Lugar, Nodo } from '../motor/tipos'
import { extremosDeVia } from '../motor/vias'
import { Campo, CampoTexto } from './Campo'
import { corto, decimal, dinero, municipioDe, TIPO, toneladas, viajes } from './formato'
import { Icono, Marca } from './Icono'
import { sumarTramos, trazosDe } from './trazado'

const M = 1e6

/** Detalle de lo elegido en el mapa, con sus datos editables. */
export function Inspector({ c, soloLectura }: { c: Calculado; soloLectura?: boolean }) {
  const sel = usar((e) => e.seleccion)
  const red = usar((e) => e.red)
  if (!sel) return null
  const cuerpo =
    sel.tipo === 'nodo' ? <DetalleNodo key={sel.id} id={sel.id} c={c} ver={soloLectura} />
    : sel.tipo === 'via' ? <DetalleVia key={sel.id} via={Number(sel.id)} c={c} />
    : <DetalleRuta key={sel.id} id={sel.id} c={c} ver={soloLectura} />
  const existe = sel.tipo === 'via' || sel.id.split('>').every((id) => nodoDe(red, id))
  return (
    <section class="inspector">
      <button class="volver" onClick={() => seleccionar(null)}><Icono n="atras" t={18} /> Volver al resumen</button>
      {existe ? cuerpo : <p>Este lugar ya no existe.</p>}
    </section>
  )
}

const VISIBLES = 10
function ListaEnvios({ filas }: { filas: { id: string; prefijo?: string; nombre: string; t: number; viajes: number }[] }) {
  const [todos, setTodos] = useState(false)
  const orden = [...filas].sort((a, b) => b.t - a.t)
  return (
    <>
      <ul class="envios">
        {orden.slice(0, todos ? undefined : VISIBLES).map((f) => (
          <li key={f.id}>
            <button onClick={() => seleccionar({ tipo: 'ruta', id: f.id })}>
              <span>{f.prefijo && <small>{f.prefijo}</small>} {f.nombre}</span>
              <span class="num">{toneladas(f.t)}<small>{viajes(f.viajes)}</small></span>
            </button>
          </li>
        ))}
      </ul>
      {orden.length > VISIBLES && <button class="enlace" onClick={() => setTodos(!todos)}>{todos ? 'Ver menos' : `Ver los ${orden.length} envíos`}</button>}
    </>
  )
}

function Envios({ id, c }: { id: string; c: Calculado }) {
  const dia = usar((e) => e.dia)
  const hoy = trazosDe(c.red, c.plan, dia).filter((r) => r.de.id === id || r.a.id === id)
  if (!hoy.length) return <p class="nota">No participa en el plan{c.red.parametros.dias > 1 ? ' de este día' : ''}.</p>
  return (
    <ListaEnvios
      filas={hoy.map((r) => {
        const sale = r.de.id === id
        return { id: r.id, prefijo: sale ? 'Hacia' : 'Desde', nombre: corto((sale ? r.a : r.de).nombre), t: r.t, viajes: r.viajes }
      })}
    />
  )
}

/** Un tramo de carretera con todo lo que pasa por él. */
function DetalleVia({ via, c }: { via: number; c: Calculado }) {
  const dia = usar((e) => e.dia)
  const pasan = trazosDe(c.red, c.plan, dia).filter((r) => r.vias.some((s) => Math.abs(s) - 1 === via))
  const t = sumarTramos(pasan).get(via)
  const extremos = extremosDeVia(via)
  const [a, b] = extremos.map(municipioDe)
  const probar = (cod: string) => {
    crearEscenario({ nombre: `Sin paso por ${municipioDe(cod)}`, pasosCerrados: [cod] })
    seleccionar(null)
    irA('escenarios')
  }
  return (
    <>
      <header>
        <h2>Vía {a} a {b}</h2>
        <p>{t ? `Pasan ${toneladas(t.recogida + t.entrega)} de pescado` : 'El plan no usa esta vía'}</p>
      </header>
      {t && (
        <dl class="datos dos">
          <div><dt>Hacia acopios</dt><dd>{toneladas(t.recogida)}</dd></div>
          <div><dt>Hacia mercados</dt><dd>{toneladas(t.entrega)}</dd></div>
        </dl>
      )}
      <h3>¿Y si se cierra?</h3>
      <p class="nota">Crea un escenario sin paso por uno de los dos municipios. El plan busca otras vías y otros proveedores.</p>
      <div class="acciones">
        {extremos.map((cod) => <button key={cod} class="boton" onClick={() => probar(cod)}>Cerrar el paso por {municipioDe(cod)}</button>)}
      </div>
      {pasan.length > 0 && (
        <>
          <h3>Envíos que la usan</h3>
          <ListaEnvios filas={pasan.map((r) => ({ id: r.id, nombre: `${corto(r.de.nombre)} a ${corto(r.a.nombre)}`, t: r.t, viajes: r.viajes }))} />
        </>
      )}
    </>
  )
}

const ACCESO = { rio: 'Se llega por río', mar: 'Se llega por mar', aire: 'Se llega por avión' }
/** De dónde sale la cifra: nunca se presenta una estimación como dato oficial. */
function Origen({ n }: { n: Lugar }) {
  return (
    <div class={`origen ${n.dato ?? 'propio'}`}>
      <strong>{n.dato === 'oficial' ? 'Dato oficial' : n.dato === 'estimado' ? 'Dato estimado' : 'Dato tuyo'}</strong>
      <p>{n.nota ?? 'Escrito a mano en este navegador.'}{n.externo && ' Está fuera de la zona elegida, pero la abastece.'}</p>
      {n.acceso && <p>{ACCESO[n.acceso]}: suma {dinero((n.recargo ?? 0))} por tonelada al flete.</p>}
    </div>
  )
}

function DetalleNodo({ id, c, ver }: { id: string; c: Calculado; ver?: boolean }) {
  const red = usar((e) => e.red)
  const n = nodoDe(red, id)
  const [seguro, setSeguro] = useState(false)
  if (!n) return null
  const poner = (k: string) => (v: number | undefined) => editarNodo(id, { [k]: v } as Partial<Nodo>)
  return (
    <>
      <header>
        <h2><Marca tipo={n.tipo} /> {n.nombre}</h2>
        <p>{TIPO[n.tipo]}{n.municipio && n.municipio !== n.nombre && ` en ${n.municipio}`}{n.departamento && `, ${n.departamento}`}</p>
      </header>
      <Origen n={n} />
      <h3>En este plan</h3>
      <Envios id={id} c={c} />
      {n.tipo === 'mercado' && <Cadenas id={id} c={c} />}
      {!ver && (
        <>
          <h3>Datos</h3>
          <div class="campos">
            <CampoTexto etiqueta="Nombre" valor={n.nombre} alCambiar={(nombre) => editarNodo(id, { nombre })} />
            {n.tipo === 'estacion' && (
              <>
                <Campo etiqueta="Cosecha máxima" unidad="t/día" valor={n.oferta} alCambiar={poner('oferta')} />
                <Campo etiqueta="Precio de compra" unidad="M COP/t" escala={1 / M} valor={n.costo} alCambiar={poner('costo')} />
              </>
            )}
            {n.tipo === 'acopio' && (
              <>
                <Campo etiqueta="Capacidad" unidad="t/día" valor={n.capacidad} alCambiar={poner('capacidad')} />
                <Campo etiqueta="Costo de abrir" unidad="M COP/día" escala={1 / M} valor={n.costoFijo} alCambiar={poner('costoFijo')} />
                <Campo etiqueta="Merma" unidad="%" escala={100} max={99} valor={n.merma} alCambiar={poner('merma')} />
                <Campo etiqueta="Calidad de salida" unidad="%" escala={100} max={100} valor={n.calidad} alCambiar={poner('calidad')} />
              </>
            )}
            {n.tipo === 'mercado' && (
              <>
                <Campo etiqueta="Pedido" unidad="t/día" valor={n.demanda} alCambiar={poner('demanda')} />
                <Campo etiqueta="Precio de venta" unidad="M COP/t" escala={1 / M} valor={n.precio} alCambiar={poner('precio')} />
                <Campo etiqueta="Calidad mínima" unidad="%" escala={100} max={100} valor={n.calidadMinima} alCambiar={poner('calidadMinima')} />
              </>
            )}
          </div>
          <div class="acciones">
            <button class="boton" onClick={() => cambiar({ colocando: { mover: id } })}><Icono n="mover" t={18} /> Mover en el mapa</button>
            {seguro ? (
              <button class="boton peligro" onClick={() => borrarNodo(id)}>Sí, eliminar</button>
            ) : (
              <button class="boton" onClick={() => setSeguro(true)}><Icono n="borrar" t={18} /> Eliminar</button>
            )}
          </div>
        </>
      )}
    </>
  )
}

/** Las tres maneras más baratas de abastecer un mercado. */
function Cadenas({ id, c }: { id: string; c: Calculado }) {
  const nombre = (x: string) => corto(nodoDe(c.red, x)?.nombre ?? x)
  const cadenas = useMemo(() => cadenasHacia(c.red, id).slice(0, 3), [c.red, id])
  if (!cadenas.length) return <p class="nota">Ningún acopio puede atenderlo: revisa las rutas cerradas y la calidad mínima.</p>
  return (
    <>
      <h3>Caminos más baratos</h3>
      <ol class="cadenas">
        {cadenas.map((k) => (
          <li key={k.estacion + k.acopio}>
            <span>{nombre(k.estacion)}, por {nombre(k.acopio)}</span>
            <span class="num">{dinero(k.costo)}/t<small>{decimal(k.km)} km</small></span>
          </li>
        ))}
      </ol>
      <p class="nota">Costo por tonelada entregada, con compra, viajes llenos y mermas. El plan puede elegir otro camino cuando los acopios se llenan.</p>
    </>
  )
}

function DetalleRuta({ id, c, ver }: { id: string; c: Calculado; ver?: boolean }) {
  const red = usar((e) => e.red)
  const dia = usar((e) => e.dia)
  const [de, a] = id.split('>')
  const [o, d] = [de, a].map((x) => red.nodos.find((n) => n.id === x))
  const ruta = rutaEntre(red, de, a)
  if (!o || !d || !ruta) return null
  const ajuste = red.ajustes.find((r) => r.de === de && r.a === a)
  const envio = c.plan.envios.find((e) => e.dia === dia && e.ruta === id)
  return (
    <>
      <header>
        <h2>{corto(o.nombre)} a {corto(d.nombre)}</h2>
        <p>{decimal(ruta.km)} km en {ruta.tramo === 'recogida' ? 'camión' : 'furgón'} de {decimal(ruta.carga)} t</p>
      </header>
      {envio ? (
        <dl class="datos">
          <div><dt>Salen</dt><dd>{toneladas(envio.sale)}</dd></div>
          <div><dt>Llegan</dt><dd>{toneladas(envio.llega)}</dd></div>
          <div><dt>Viajes</dt><dd>{decimal(envio.viajes)}</dd></div>
          <div><dt>Costo</dt><dd>{dinero(envio.costo)}</dd></div>
        </dl>
      ) : (
        <p class="nota">Esta ruta no se usa en el plan.</p>
      )}
      {!ver && (
        <>
          <h3>Condiciones de la ruta</h3>
          <label class="interruptor">
            <input type="checkbox" checked={!!ajuste?.cerrada} onChange={(e) => ajustarRuta(de, a, { cerrada: e.currentTarget.checked })} />
            <span>Ruta cerrada</span>
          </label>
          <div class="campos">
            <Campo etiqueta="Distancia" unidad="km" min={0.1} valor={ajuste?.km} automatico={Number.isFinite(kmAutomatico(red, o, d)) ? decimal(kmAutomatico(red, o, d)) : 'Sin paso'} alCambiar={(km) => ajustarRuta(de, a, { km })} />
            <Campo
              etiqueta="Sobrecosto"
              unidad="%"
              min={-90}
              max={900}
              valor={ajuste?.recargo === undefined ? undefined : Math.round((ajuste.recargo - 1) * 1000) / 10}
              automatico="0"
              alCambiar={(v) => ajustarRuta(de, a, { recargo: v ? 1 + v / 100 : undefined })}
            />
            <Campo etiqueta="Tope" unidad="t/día" valor={ajuste?.capacidad} automatico="Sin tope" alCambiar={(capacidad) => ajustarRuta(de, a, { capacidad })} />
          </div>
          {ajuste && (
            <button class="boton" onClick={() => ajustarRuta(de, a, { cerrada: undefined, km: undefined, recargo: undefined, capacidad: undefined })}>
              Volver a los valores automáticos
            </button>
          )}
        </>
      )}
    </>
  )
}
