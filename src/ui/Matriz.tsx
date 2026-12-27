import { useMemo, useState } from 'preact/hooks'
import { irA, seleccionar, usar } from '../estado/almacen'
import { acopios, costoTonelada, nodoDe, rutaEntre } from '../motor/red'
import type { Red } from '../motor/tipos'
import { Elegir } from './Elegir'
import { corto, decimal, entero, plano } from './formato'
import { Icono } from './Icono'
import { useVentana } from './ventana'

const COLUMNAS = 8
const MAX_COLUMNAS = 14

/** Lo que cuesta llegar de cada lugar a cada acopio, como una tabla de distancias de carretera. */
export function Matriz({ red }: { red: Red }) {
  const plan = usar((e) => e.base?.plan)
  const [tipo, setTipo] = useState<'estacion' | 'mercado'>('mercado')
  const [medida, setMedida] = useState<'costo' | 'km'>('costo')
  const [filtro, setFiltro] = useState('')
  const [cols, setCols] = useState<string[]>(() => {
    const usa = new Map<string, number>()
    for (const u of plan?.acopios ?? []) usa.set(u.acopio, (usa.get(u.acopio) ?? 0) + u.recibe)
    return acopios(red).map((a) => a.id).sort((a, b) => (usa.get(b) ?? 0) - (usa.get(a) ?? 0)).slice(0, COLUMNAS)
  })
  const visibles = cols.filter((id) => nodoDe(red, id))
  const filas = useMemo(
    () => red.nodos
      .filter((n) => n.tipo === tipo && plano(`${n.nombre} ${n.municipio} ${n.departamento}`).includes(plano(filtro)))
      .sort((a, b) => (b.tipo === 'mercado' ? b.demanda : b.tipo === 'estacion' ? b.oferta : 0) - (a.tipo === 'mercado' ? a.demanda : a.tipo === 'estacion' ? a.oferta : 0)),
    [red, tipo, filtro],
  )
  const v = useVentana(filas.length, 40)
  const cerradas = useMemo(() => new Set(red.ajustes.filter((r) => r.cerrada).map((r) => `${r.de}>${r.a}`)), [red])
  const valor = (id: string) => {
    const [de, a] = id.split('>')
    const r = rutaEntre(red, de, a)
    return !r || cerradas.has(id) || !Number.isFinite(r.km) ? null : medida === 'km' ? r.km : costoTonelada(r) / 1000
  }
  // El tono crece con el logaritmo: de Bogotá a Soacha y de Bogotá a Leticia caben en la misma escala.
  const tono = (x: number) => Math.min(60, Math.max(0, medida === 'km' ? 9.5 * Math.log(1 + x / 12) : 13 * Math.log(1 + x / 70)))

  return (
    <section class="matriz">
      <h2>Cuánto cuesta llegar</h2>
      <p>Por carretera, con los datos de esta red. Toca una casilla para ver la ruta o cambiarla.</p>
      <div class="tabla-barra">
        <div class="segmentos" role="group" aria-label="Qué recorrido">
          <button aria-pressed={tipo === 'mercado'} onClick={() => setTipo('mercado')}>De acopios a mercados</button>
          <button aria-pressed={tipo === 'estacion'} onClick={() => setTipo('estacion')}>De granjas a acopios</button>
        </div>
        <div class="segmentos" role="group" aria-label="Medida">
          <button aria-pressed={medida === 'costo'} onClick={() => setMedida('costo')}>Pesos por kg</button>
          <button aria-pressed={medida === 'km'} onClick={() => setMedida('km')}>Kilómetros</button>
        </div>
      </div>
      <div class="tabla-barra alineada">
        <input type="search" placeholder="Filtrar filas" aria-label="Filtrar filas de la tabla de costos" value={filtro} onInput={(e) => setFiltro(e.currentTarget.value)} />
        {visibles.length < MAX_COLUMNAS && (
          <Elegir etiqueta="Agregar un acopio como columna" ejemplo="Agregar un acopio" opciones={() => acopios(red).filter((a) => !visibles.includes(a.id)).map((a) => ({ id: a.id, texto: a.nombre, detalle: a.municipio }))} alElegir={(id) => setCols([...visibles, id])} />
        )}
      </div>
      <div class="tabla-caja ventana" ref={v.ref} onScroll={v.medir} tabIndex={0} role="region" aria-label="Tabla de costos entre lugares">
        <table>
          <thead>
            <tr>
              <th scope="col">{tipo === 'mercado' ? 'Mercado' : 'Granja'}</th>
              {visibles.map((id) => (
                <th key={id} scope="col">
                  <span>{corto(nodoDe(red, id)!.nombre)}</span>
                  <button aria-label={`Quitar ${nodoDe(red, id)!.nombre} de la tabla`} onClick={() => setCols(visibles.filter((x) => x !== id))}><Icono n="cerrar" t={13} /></button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {v.antes > 0 && <tr aria-hidden="true" style={{ height: v.antes }} />}
            {filas.slice(v.desde, v.hasta).map((n) => {
              const ids = visibles.map((a) => (tipo === 'mercado' ? `${a}>${n.id}` : `${n.id}>${a}`))
              const xs = ids.map(valor)
              const menor = Math.min(...xs.map((x) => x ?? Infinity))
              return (
                <tr key={n.id}>
                  <th scope="row">{corto(n.nombre)}</th>
                  {xs.map((x, i) => (
                    <td key={ids[i]} style={x === null ? undefined : { '--tono': `${tono(x)}%` }} class={x === menor ? 'gana' : ''}>
                      {x === null ? <span class="nota">Sin paso</span> : (
                        <button
                          aria-label={`${corto(nodoDe(red, visibles[i])!.nombre)} y ${corto(n.nombre)}: ${medida === 'km' ? `${decimal(x)} km` : `${entero(x)} pesos por kg`}`}
                          onClick={() => { irA('plan'); setTimeout(() => seleccionar({ tipo: 'ruta', id: ids[i] }), 60) }}
                        >{entero(x)}</button>
                      )}
                    </td>
                  ))}
                </tr>
              )
            })}
            {v.despues > 0 && <tr aria-hidden="true" style={{ height: v.despues }} />}
          </tbody>
        </table>
      </div>
      <p class="nota">En negrita, el acopio más barato de cada fila entre los que se muestran.</p>
    </section>
  )
}
