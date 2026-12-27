import { useState } from 'preact/hooks'
import { medirPorCarretera } from '../datos/carreteras'
import { csvANodos, nodosACsv } from '../datos/csv'
import { validarEscenarios, validarRed } from '../datos/validar'
import {
  ajustarRuta, avisar, borrarNodo, cambiar, cambiarParametros, cambiarRed, cargarRed, editarNodo, escenariosIniciales, irA, redEjemplo, usar,
} from '../estado/almacen'
import type { Nodo, Red, TipoNodo, Vehiculo } from '../motor/tipos'
import { Campo, CampoTexto } from '../ui/Campo'
import { corto, decimal, descargar, DIAS, nombreDe, plural } from '../ui/formato'
import { Icono, Marca } from '../ui/Icono'

const M = 1e6
type Columna = { k: string; titulo: string; unidad: string; escala?: number; max?: number }
const GRUPOS: { tipo: TipoNodo; titulo: string; nuevo: string; columnas: Columna[] }[] = [
  {
    tipo: 'estacion', titulo: 'Estaciones', nuevo: 'Agregar estación',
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
    tipo: 'mercado', titulo: 'Supermercados', nuevo: 'Agregar supermercado',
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

  const abrir = async (archivo?: File) => {
    if (!archivo) return
    setErrores([])
    try {
      const texto = await archivo.text()
      if (/\.csv$/i.test(archivo.name)) {
        const { nodos, errores } = csvANodos(texto)
        if (errores.length) return setErrores(errores)
        const ids = new Set(nodos.map((n) => n.id))
        const nueva: Red = { ...red, nodos, ajustes: red.ajustes.filter((r) => ids.has(r.de) && ids.has(r.a)) }
        delete nueva.kmCarretera
        return cargarRed(nueva, null, `Se cargaron ${plural(nodos.length, 'lugar', 'lugares')}.`)
      }
      let json: { red?: unknown; escenarios?: unknown }
      try {
        json = JSON.parse(texto)
      } catch {
        throw new Error('El archivo no es un JSON ni un CSV válido.')
      }
      const nueva = validarRed(json.red ?? json)
      cargarRed(nueva, json.escenarios ? validarEscenarios(json.escenarios, nueva) : null, 'La red se cargó.')
    } catch (e) {
      setErrores([(e as Error).message])
    }
  }

  return (
    <div class="pagina">
      <header class="pagina-titulo">
        <h1>Datos de la red</h1>
        <p>Los cambios se guardan solo en este navegador y el plan se recalcula al instante.</p>
        <div class="acciones">
          <label class="boton"><Icono n="subir" t={18} /> Importar<input type="file" class="solo-lector" accept=".json,.csv" onChange={(e) => { abrir(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} /></label>
          <button class="boton" onClick={() => descargar('lugares.csv', nodosACsv(red.nodos), 'text/csv')}><Icono n="descargar" t={18} /> Lugares en CSV</button>
          <CopiaCompleta />
          <button class="boton" disabled={red === redEjemplo} onClick={() => cargarRed(redEjemplo, escenariosIniciales(), 'Volviste a la red de ejemplo.')}>Volver al ejemplo</button>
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
  return (
    <button class="boton" onClick={() => descargar('ruta-acuicola.json', JSON.stringify({ red, escenarios }, null, 2), 'application/json')}>
      <Icono n="descargar" t={18} /> Copia completa
    </button>
  )
}

function Tabla({ g, nodos }: { g: (typeof GRUPOS)[number]; nodos: Nodo[] }) {
  const [filtro, setFiltro] = useState('')
  const [orden, setOrden] = useState<{ k: string; asc: boolean }>({ k: '', asc: true })
  const plano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const v = (n: Nodo, k: string) => (n as unknown as Record<string, string | number>)[k]
  const filas = nodos.filter((n) => plano(`${n.nombre} ${n.municipio} ${n.departamento}`).includes(plano(filtro)))
  if (orden.k) {
    filas.sort((a, b) => {
      const [x, y] = [v(a, orden.k), v(b, orden.k)]
      return (typeof x === 'string' ? x.localeCompare(String(y), 'es') : x - Number(y)) * (orden.asc ? 1 : -1)
    })
  }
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
      <div class="tabla-caja">
        <table class="tabla">
          <thead>
            <tr>
              {titulo('nombre', 'Nombre')}
              {titulo('municipio', 'Municipio')}
              {g.columnas.map((c) => titulo(c.k, c.titulo, c.unidad))}
              <th><span class="solo-lector">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {filas.map((n) => (
              <tr key={n.id}>
                <td><CampoTexto oculta etiqueta={`Nombre de ${n.nombre}`} valor={n.nombre} alCambiar={(nombre) => editarNodo(n.id, { nombre })} /></td>
                <td><CampoTexto oculta etiqueta={`Municipio de ${n.nombre}`} valor={n.municipio} alCambiar={(municipio) => editarNodo(n.id, { municipio })} /></td>
                {g.columnas.map((c) => (
                  <td key={c.k} class="corta">
                    <Campo oculta etiqueta={`${c.titulo} de ${n.nombre}`} escala={c.escala} max={c.max} valor={v(n, c.k) as number} alCambiar={(x) => editarNodo(n.id, { [c.k]: x } as Partial<Nodo>)} />
                  </td>
                ))}
                <td><button class="solo-icono" aria-label={`Eliminar ${n.nombre}`} title="Eliminar" onClick={() => borrarNodo(n.id)}><Icono n="borrar" t={18} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filas.length && <p class="nota">{nodos.length ? 'Ningún lugar coincide con la búsqueda.' : 'Todavía no hay ninguno.'}</p>}
      </div>
    </>
  )
}

function Rutas({ red }: { red: Red }) {
  const [midiendo, setMidiendo] = useState(false)
  const medidas = Object.keys(red.kmCarretera ?? {}).length
  const medir = async () => {
    setMidiendo(true)
    try {
      cambiarRed({ ...red, kmCarretera: await medirPorCarretera(red) }, 'Distancias medidas por carretera.')
    } catch (e) {
      avisar((e as Error).message)
    }
    setMidiendo(false)
  }
  return (
    <div class="columna">
      <h2>Distancias</h2>
      <p>
        {medidas
          ? `${plural(medidas, 'distancia medida', 'distancias medidas')} por carretera. Si mueves un lugar, las suyas vuelven a estimarse.`
          : `Se estiman como la línea recta por ${decimal(red.parametros.factorVial)}. Puedes medirlas por carretera con el servicio público OSRM, que recibe solo las coordenadas.`}
      </p>
      <div class="acciones">
        <button class="boton" disabled={midiendo} onClick={medir}>{midiendo ? 'Midiendo…' : 'Medir por carretera'}</button>
        {medidas > 0 && <button class="boton" onClick={() => { const { kmCarretera: _, ...r } = red; cambiarRed(r, 'Distancias estimadas otra vez.') }}>Volver a estimar</button>}
      </div>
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
  )
}

function Costos() {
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
      {vehiculo('camion', 'Camión', 'De las estaciones a los acopios')}
      {vehiculo('furgon', 'Furgón', 'De los acopios a los supermercados')}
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
          <Campo etiqueta="Factor de carretera" ayuda="Kilómetros reales por cada kilómetro en línea recta" min={1} max={5} valor={p.factorVial} alCambiar={uno('factorVial')} />
          <Campo etiqueta="Peso del combustible" ayuda="Parte del costo por km" unidad="%" escala={100} max={100} valor={p.parteCombustible} alCambiar={uno('parteCombustible')} />
        </div>
      </fieldset>
      {ritmo('ritmoDemanda', 'Pedidos por día')}
      {ritmo('ritmoCosecha', 'Cosecha por día')}
    </div>
  )
}
