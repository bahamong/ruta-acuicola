import { useMemo, useState } from 'preact/hooks'
import { catalogo } from '../datos/nacional'
import { csvANodos, nodosACsv } from '../datos/csv'
import { validarEscenarios, validarRed } from '../datos/validar'
import {
  agregarRed, ajustarRuta, borrarNodo, cambiar, cambiarParametros, cambiarRed, conMunicipios, editarNodo, irA, restablecerZona, usar,
} from '../estado/almacen'
import { nombreDepto } from '../motor/catalogo'
import type { Nodo, Red, TipoNodo, Vehiculo } from '../motor/tipos'
import { Campo, CampoTexto } from '../ui/Campo'
import { Elegir } from '../ui/Elegir'
import { corto, decimal, descargar, DIAS, entero, municipioDe, nombreDe, plano, plural } from '../ui/formato'
import { Icono, Marca } from '../ui/Icono'
import { Matriz } from '../ui/Matriz'
import { useVentana } from '../ui/ventana'

const M = 1e6
type Columna = { k: string; titulo: string; unidad: string; escala?: number; max?: number }
const GRUPOS: { tipo: TipoNodo; titulo: string; nuevo: string; columnas: Columna[] }[] = [
  {
    tipo: 'estacion', titulo: 'Granjas', nuevo: 'Agregar granja',
    columnas: [
      { k: 'oferta', titulo: 'Cosecha', unidad: 't/día' },
      { k: 'costo', titulo: 'Compra', unidad: 'M/t', escala: 1 / M },
    ],
  },
  {
    tipo: 'acopio', titulo: 'Acopios', nuevo: 'Agregar acopio',
    columnas: [
      { k: 'capacidad', titulo: 'Capacidad', unidad: 't/día' },
      { k: 'costoFijo', titulo: 'Abrir', unidad: 'M/día', escala: 1 / M },
      { k: 'merma', titulo: 'Merma', unidad: '%', escala: 100, max: 99 },
      { k: 'calidad', titulo: 'Calidad', unidad: '%', escala: 100, max: 100 },
    ],
  },
  {
    tipo: 'mercado', titulo: 'Mercados', nuevo: 'Agregar mercado',
    columnas: [
      { k: 'demanda', titulo: 'Pedido', unidad: 't/día' },
      { k: 'precio', titulo: 'Venta', unidad: 'M/t', escala: 1 / M },
      { k: 'calidadMinima', titulo: 'Calidad mínima', unidad: '%', escala: 100, max: 100 },
    ],
  },
]

export default function Datos() {
  const red = usar((e) => e.red)
  const [tipo, setTipo] = useState<TipoNodo | 'rutas' | 'costos'>('estacion')
  const [errores, setErrores] = useState<string[]>([])
  const g = GRUPOS.find((x) => x.tipo === tipo)
  const nombre = usar((e) => e.nombre)
  const cambiada = usar((e) => e.cambiada)
  const esZona = usar((e) => e.id.startsWith('zona:'))
  const cuenta = useMemo(() => ({ oficial: red.nodos.filter((n) => n.dato === 'oficial').length, estimado: red.nodos.filter((n) => n.dato === 'estimado').length }), [red.nodos])

  const abrir = async (archivo?: File) => {
    if (!archivo) return
    setErrores([])
    try {
      const texto = await archivo.text()
      if (/\.csv$/i.test(archivo.name)) {
        const { nodos, errores } = csvANodos(texto)
        if (errores.length) return setErrores(errores)
        const nueva = conMunicipios({ nodos, ajustes: [], parametros: red.parametros })
        return void agregarRed(archivo.name.replace(/\.csv$/i, ''), nueva, null, `Se cargaron ${plural(nodos.length, 'lugar', 'lugares')} en una red nueva.`)
      }
      let json: { red?: unknown; escenarios?: unknown; nombre?: unknown }
      try {
        json = JSON.parse(texto)
      } catch {
        throw new Error('El archivo no es un JSON ni un CSV válido.')
      }
      const nueva = conMunicipios(validarRed(json.red ?? json))
      const titulo = typeof json.nombre === 'string' && json.nombre ? json.nombre.slice(0, 80) : archivo.name.replace(/\.json$/i, '')
      void agregarRed(titulo, nueva, json.escenarios ? validarEscenarios(json.escenarios, nueva) : null, 'La red se cargó y quedó guardada.')
    } catch (e) {
      setErrores([(e as Error).message])
    }
  }

  return (
    <div class="pagina">
      <header class="pagina-titulo">
        <h1>Datos de la red</h1>
        <p>
          {nombre}: {plural(red.nodos.length, 'lugar', 'lugares')}
          {cuenta.oficial > 0 && `, ${entero(cuenta.oficial)} con cifras oficiales`}{cuenta.estimado > 0 && ` y ${entero(cuenta.estimado)} con cifras estimadas a partir de datos oficiales`}. Toca una cifra para cambiarla: se guarda solo en este navegador.
        </p>
        <div class="acciones">
          <label class="boton"><Icono n="subir" t={18} /> Importar<input type="file" class="solo-lector" accept=".json,.csv" onChange={(e) => { abrir(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} /></label>
          <button class="boton" onClick={() => descargar('lugares.csv', nodosACsv(red.nodos), 'text/csv')}><Icono n="descargar" t={18} /> Lugares en CSV</button>
          <CopiaCompleta />
          {esZona && <button class="boton" disabled={!cambiada} onClick={() => void restablecerZona()}>Volver a los datos reales</button>}
        </div>
        {errores.length > 0 && (
          <div class="error" role="alert">
            <strong>No se importó nada.</strong>
            <ul>{errores.slice(0, 8).map((e) => <li key={e}>{e}</li>)}</ul>
            {errores.length > 8 && <p>Y {errores.length - 8} errores más.</p>}
          </div>
        )}
      </header>

      <div class="segmentos grandes" role="group" aria-label="Qué datos ver">
        {GRUPOS.map((x) => (
          <button key={x.tipo} aria-pressed={tipo === x.tipo} onClick={() => setTipo(x.tipo)}>
            <Marca tipo={x.tipo} /> {x.titulo} <small>{red.nodos.filter((n) => n.tipo === x.tipo).length}</small>
          </button>
        ))}
        <button aria-pressed={tipo === 'rutas'} onClick={() => setTipo('rutas')}>Rutas</button>
        <button aria-pressed={tipo === 'costos'} onClick={() => setTipo('costos')}>Costos y ritmo</button>
      </div>

      {g && <Tabla key={g.tipo} g={g} nodos={red.nodos.filter((n) => n.tipo === g.tipo)} />}
      {tipo === 'rutas' && <Rutas red={red} />}
      {tipo === 'costos' && <Costos />}
    </div>
  )
}

function CopiaCompleta() {
  const red = usar((e) => e.red)
  const escenarios = usar((e) => e.escenarios)
  const nombre = usar((e) => e.nombre)
  return (
    <button class="boton" onClick={() => descargar('ruta-acuicola.json', JSON.stringify({ nombre, red, escenarios }), 'application/json')}>
      <Icono n="descargar" t={18} /> Copia completa
    </button>
  )
}

function Tabla({ g, nodos }: { g: (typeof GRUPOS)[number]; nodos: Nodo[] }) {
  const [filtro, setFiltro] = useState('')
  const [orden, setOrden] = useState<{ k: string; asc: boolean }>({ k: '', asc: true })
  const v = (n: Nodo, k: string) => (n as unknown as Record<string, string | number>)[k]
  const buscado = plano(filtro)
  const filas = nodos.filter((n) => !buscado || plano(`${n.nombre} ${n.municipio} ${n.departamento}`).includes(buscado))
  if (orden.k) {
    filas.sort((a, b) => {
      const [x, y] = [v(a, orden.k), v(b, orden.k)]
      return (typeof x === 'number' ? x - Number(y) : String(x ?? 'tuyo').localeCompare(String(y ?? 'tuyo'), 'es')) * (orden.asc ? 1 : -1)
    })
  }
  const w = useVentana(filas.length, 47)
  const titulo = (k: string, t: string, unidad?: string) => (
    <th scope="col" key={k} aria-sort={orden.k === k ? (orden.asc ? 'ascending' : 'descending') : undefined}>
      <button onClick={() => setOrden({ k, asc: orden.k === k ? !orden.asc : true })}>{t}{unidad && <small>{unidad}</small>}</button>
    </th>
  )
  return (
    <>
      <div class="tabla-barra">
        <input type="search" placeholder="Buscar por nombre o municipio" aria-label="Buscar" value={filtro} onInput={(e) => setFiltro(e.currentTarget.value)} />
        <button class="boton principal" onClick={() => { irA('plan'); setTimeout(() => cambiar({ colocando: { tipo: g.tipo } }), 60) }}><Icono n="mas" t={18} /> {g.nuevo}</button>
      </div>
      <div class="tabla-caja ventana" ref={w.ref} onScroll={w.medir} tabIndex={0} role="region" aria-label={g.titulo}>
        <table class="tabla">
          <thead>
            <tr>
              {titulo('nombre', 'Nombre')}
              {titulo('municipio', 'Municipio')}
              {titulo('departamento', 'Departamento')}
              {g.columnas.map((c) => titulo(c.k, c.titulo, c.unidad))}
              {titulo('dato', 'Origen')}
              <th><span class="solo-lector">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {w.antes > 0 && <tr aria-hidden="true" style={{ height: w.antes }} />}
            {filas.slice(w.desde, w.hasta).map((n) => (
              <tr key={n.id}>
                <td><CampoTexto oculta etiqueta={`Nombre de ${n.nombre}`} valor={n.nombre} alCambiar={(nombre) => editarNodo(n.id, { nombre })} /></td>
                <td class="fija">{n.municipio}</td>
                <td class="fija">{n.departamento}</td>
                {g.columnas.map((c) => (
                  <td key={c.k} class="corta">
                    <Campo oculta etiqueta={`${c.titulo} de ${n.nombre}`} escala={c.escala} max={c.max} valor={v(n, c.k) as number} alCambiar={(x) => editarNodo(n.id, { [c.k]: x } as Partial<Nodo>)} />
                  </td>
                ))}
                <td class="fija"><span class={`etiqueta ${n.dato ?? 'propio'}`} title={n.nota}>{n.dato === 'oficial' ? 'Oficial' : n.dato === 'estimado' ? 'Estimado' : 'Tuyo'}</span></td>
                <td><button class="solo-icono" aria-label={`Eliminar ${n.nombre}`} title="Eliminar" onClick={() => borrarNodo(n.id)}><Icono n="borrar" t={18} /></button></td>
              </tr>
            ))}
            {w.despues > 0 && <tr aria-hidden="true" style={{ height: w.despues }} />}
          </tbody>
        </table>
        {!filas.length && <p class="nota">{nodos.length ? 'Ningún lugar coincide con la búsqueda.' : 'Todavía no hay ninguno.'}</p>}
      </div>
    </>
  )
}

function Rutas({ red }: { red: Red }) {
  const c = catalogo()
  const pasos = red.pasosCerrados ?? []
  const cerrar = (lista: string[]) => {
    const { pasosCerrados: _, ...r } = red
    cambiarRed(lista.length ? { ...r, pasosCerrados: lista } : r)
  }
  return (
    <>
      <Matriz red={red} />
      <div class="columna">
      <h2>Pasos cerrados</h2>
      <p>Municipios por los que hoy no se puede pasar. Los camiones buscan otra vía. Para probar un cierre sin cambiar la red, usa <a href="#/escenarios">Escenarios</a>.</p>
      <Elegir
        etiqueta="Cerrar el paso por un municipio"
        ejemplo="Escribe un municipio"
        opciones={() => c.mun.codigo.map((id, i) => ({ id, texto: c.mun.nombre[i], detalle: nombreDepto(c, i) })).filter((o) => !pasos.includes(o.id))}
        alElegir={(id) => cerrar([...pasos, id])}
      />
      {pasos.length > 0 && (
        <ul class="fichas">
          {pasos.map((id) => <li key={id}>{municipioDe(id)}<button aria-label={`Quitar ${municipioDe(id)}`} onClick={() => cerrar(pasos.filter((x) => x !== id))}><Icono n="cerrar" t={14} /></button></li>)}
        </ul>
      )}
      <h2>Rutas con ajustes</h2>
      {red.ajustes.length === 0 ? (
        <p>Ninguna. Para cerrar una vía o cambiar su distancia, costo o tope, tócala en el mapa.</p>
      ) : (
        <ul class="ajustes">
          {red.ajustes.map((r) => (
            <li key={r.de + r.a}>
              <span>
                <strong>{corto(nombreDe(red, r.de))} a {corto(nombreDe(red, r.a))}</strong>
                {[r.cerrada && 'Cerrada', r.km !== undefined && `${decimal(r.km)} km`, r.recargo !== undefined && `${decimal((r.recargo - 1) * 100)} % de sobrecosto`, r.capacidad !== undefined && `Tope de ${decimal(r.capacidad)} t`].filter(Boolean).join(', ')}
              </span>
              <button class="boton" onClick={() => ajustarRuta(r.de, r.a, { cerrada: undefined, km: undefined, recargo: undefined, capacidad: undefined })}>Quitar</button>
            </li>
          ))}
        </ul>
      )}
      </div>
    </>
  )
}

/** Con viajes completos el problema crece mucho: un país entero tardaría más de un minuto. */
const MAX_VIAJES = 300

function Costos() {
  const lugares = usar((e) => e.red.nodos.length)
  const p = usar((e) => e.red.parametros)
  const vehiculo = (k: 'camion' | 'furgon', titulo: string, uso: string) => {
    const poner = (c: keyof Vehiculo) => (v?: number) => cambiarParametros({ [k]: { ...p[k], [c]: v } })
    return (
      <fieldset>
        <legend>{titulo}</legend>
        <p class="nota">{uso}</p>
        <div class="campos">
          <Campo etiqueta="Carga" unidad="t" min={0.1} valor={p[k].carga} alCambiar={poner('carga')} />
          <Campo etiqueta="Costo por km" unidad="COP" valor={p[k].costoKm} alCambiar={poner('costoKm')} />
          <Campo etiqueta="Costo por viaje" unidad="COP" ayuda="Cargue y peajes" valor={p[k].costoViaje} alCambiar={poner('costoViaje')} />
          <Campo etiqueta="CO₂ por km" unidad="kg" valor={p[k].co2Km} alCambiar={poner('co2Km')} />
        </div>
      </fieldset>
    )
  }
  const ritmo = (k: 'ritmoDemanda' | 'ritmoCosecha', titulo: string) => (
    <fieldset>
      <legend>{titulo}</legend>
      <p class="nota">100 % es un día normal. Se usa al planear una semana.</p>
      <div class="campos semana">
        {DIAS.map((d, i) => (
          <Campo key={d} etiqueta={d} unidad="%" escala={100} max={1000} valor={p[k][i]} alCambiar={(v) => cambiarParametros({ [k]: p[k].map((x, j) => (j === i ? v! : x)) })} />
        ))}
      </div>
    </fieldset>
  )
  const uno = (k: 'multa' | 'costoNoche' | 'mermaViaje' | 'mermaNoche' | 'factorVial' | 'parteCombustible') => (v?: number) => cambiarParametros({ [k]: v })
  return (
    <div class="costos">
      <fieldset class="entero">
        <legend>Cómo se paga el transporte</legend>
        <div class="segmentos" role="group" aria-label="Cómo se paga el transporte">
          <button aria-pressed={p.flete === 'compartido'} onClick={() => cambiarParametros({ flete: 'compartido' })}>Por carga compartida</button>
          <button aria-pressed={p.flete === 'viajes'} disabled={lugares > MAX_VIAJES && p.flete !== 'viajes'} onClick={() => cambiarParametros({ flete: 'viajes' })}>Por viajes completos</button>
        </div>
        <p class="nota">
          {p.flete === 'compartido' ? 'Cada carga paga la parte del camión que ocupa, como con un transportador que lleva producto de varios.' : 'Se pagan viajes enteros, aunque el camión vaya a medias, como con flota propia.'}
          {lugares > MAX_VIAJES && ` Los viajes completos se pueden calcular con hasta ${MAX_VIAJES} lugares: abre un departamento.`}
        </p>
      </fieldset>
      {vehiculo('camion', 'Camión', 'De las granjas a los acopios')}
      {vehiculo('furgon', 'Furgón', 'De los acopios a los mercados')}
      <fieldset>
        <legend>Producto</legend>
        <div class="campos">
          <Campo etiqueta="Multa por faltante" unidad="M COP/t" escala={1 / M} valor={p.multa} alCambiar={uno('multa')} />
          <Campo etiqueta="Guardar una noche" unidad="COP/t" valor={p.costoNoche} alCambiar={uno('costoNoche')} />
          <Campo etiqueta="Merma cada 100 km" unidad="%" escala={100} max={100} valor={p.mermaViaje} alCambiar={uno('mermaViaje')} />
          <Campo etiqueta="Merma por noche" unidad="%" escala={100} max={100} valor={p.mermaNoche} alCambiar={uno('mermaNoche')} />
        </div>
      </fieldset>
      <fieldset>
        <legend>Carretera</legend>
        <div class="campos">
          <Campo etiqueta="Factor de carretera" ayuda="Donde no se midieron las calles: km reales por cada km en línea recta" min={1} max={5} valor={p.factorVial} alCambiar={uno('factorVial')} />
          <Campo etiqueta="Peso del combustible" ayuda="Parte del costo por km" unidad="%" escala={100} max={100} valor={p.parteCombustible} alCambiar={uno('parteCombustible')} />
        </div>
      </fieldset>
      {ritmo('ritmoDemanda', 'Pedidos por día')}
      {ritmo('ritmoCosecha', 'Cosecha por día')}
    </div>
  )
}
