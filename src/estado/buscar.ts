import { cargarDetalle, catalogo } from '../datos/nacional'
import { nombreDepto } from '../motor/catalogo'
import { plano, TIPO } from '../ui/formato'
import { abrir, irA, obtener, seleccionar, type Vista } from './almacen'

export interface Hallazgo {
  id: string
  texto: string
  detalle: string
  grupo: 'Ir a' | 'En esta red' | 'Departamentos' | 'Municipios' | 'Centros poblados'
  /** Para ordenar entre iguales: habitantes o toneladas. */
  peso: number
  elegir: () => void
}
type Ficha = Hallazgo & { buscable: string }

const VISTAS: [Vista, string, string][] = [
  ['plan', 'Plan', 'Mapa y resumen'],
  ['escenarios', 'Escenarios', '¿Qué pasaría si…?'],
  ['analisis', 'Análisis', 'Riesgos, inversión y emisiones'],
  ['datos', 'Datos', 'Lugares, rutas y costos'],
  ['modelo', 'Cómo funciona', 'Método y fuentes de los datos'],
  ['informe', 'Informe', 'Para imprimir'],
]
const ficha = (h: Hallazgo, mas = ''): Ficha => ({ ...h, buscable: plano(`${h.texto} ${mas}`) })

let zonas: Ficha[] | undefined
/** Departamentos, municipios y centros poblados: no cambian durante la visita. */
export async function prepararZonas() {
  if (zonas) return
  const c = catalogo()
  const municipios = c.mun.codigo.map((codigo, i) =>
    ficha({ id: `m${codigo}`, texto: c.mun.nombre[i], detalle: nombreDepto(c, i), grupo: 'Municipios', peso: c.mun.poblacion[i], elegir: () => void abrir({ tipo: 'municipio', codigo }) }),
  )
  const deptos = c.departamentos.map(([codigo, nombre], k) => {
    const n = c.mun.depto.filter((d) => d === k).length
    return ficha({ id: `d${codigo}`, texto: nombre, detalle: `${n} ${n === 1 ? 'municipio' : 'municipios'}`, grupo: 'Departamentos', peso: n, elegir: () => void abrir({ tipo: 'departamentos', codigos: [codigo] }) })
  })
  const pais = ficha({ id: 'pais', texto: 'Colombia', detalle: `${c.mun.codigo.length} municipios`, grupo: 'Departamentos', peso: 1e9, elegir: () => void abrir({ tipo: 'pais' }) }, 'todo el pais')
  zonas = [pais, ...deptos, ...municipios]
  const { pueblos } = await cargarDetalle()
  zonas = zonas.concat(
    pueblos.flatMap((lista, i) =>
      lista.map(([nombre], k) =>
        ficha({
          id: `p${i}-${k}`, texto: nombre, detalle: `${c.mun.nombre[i]}, ${nombreDepto(c, i)}`, grupo: 'Centros poblados', peso: 0,
          elegir: () => void abrir({ tipo: 'municipio', codigo: c.mun.codigo[i] }).then(() => seleccionar({ tipo: 'nodo', id: `M${c.mun.codigo[i]}P${k + 1}` })),
        }),
      ),
    ),
  )
}

const ORDEN: Hallazgo['grupo'][] = ['Ir a', 'En esta red', 'Departamentos', 'Municipios', 'Centros poblados']

export function buscar(texto: string, grupos: Hallazgo['grupo'][] = ORDEN, porGrupo = 5): Hallazgo[] {
  const palabras = plano(texto).split(/\s+/).filter(Boolean)
  if (!palabras.length) return grupos.includes('Ir a') ? VISTAS.map(([v, t, d]) => vista(v, t, d)) : []
  const candidatos: Ficha[] = grupos.includes('Ir a') ? VISTAS.map(([v, t, d]) => ficha(vista(v, t, d))) : []
  if (grupos.includes('En esta red')) {
    for (const n of obtener().red.nodos) {
      // En una red de zonas, un mercado y su municipio son lo mismo: basta con uno.
      const peso = n.tipo === 'estacion' ? n.oferta : n.tipo === 'acopio' ? n.capacidad : n.demanda
      candidatos.push(ficha({
        id: `n${n.id}`, texto: n.nombre, detalle: `${TIPO[n.tipo]}${n.municipio && n.municipio !== n.nombre ? ` en ${n.municipio}` : ''}, ${n.departamento}`, grupo: 'En esta red', peso,
        elegir: () => {
          irA('plan')
          // Tras el cambio de vista, que limpia la selección.
          setTimeout(() => seleccionar({ tipo: 'nodo', id: n.id }), 60)
        },
      }))
    }
  }
  candidatos.push(...(zonas ?? []).filter((z) => grupos.includes(z.grupo)))
  const exacto = palabras.join(' ')
  const nota = (f: Ficha) => (f.buscable === exacto ? 3 : f.buscable.startsWith(exacto) ? 2 : palabras.every((p) => f.buscable.split(' ').some((x) => x.startsWith(p))) ? 1 : 0)
  const hallados = candidatos
    .filter((f) => palabras.every((p) => f.buscable.includes(p)) || palabras.every((p) => `${f.buscable} ${plano(f.detalle)}`.includes(p)))
    .map((f) => ({ f, n: nota(f) }))
    .sort((a, b) => b.n - a.n || b.f.peso - a.f.peso)
  return ORDEN.flatMap((g) => hallados.filter((x) => x.f.grupo === g).slice(0, porGrupo).map((x) => x.f))
}
const vista = (v: Vista, texto: string, detalle: string): Hallazgo => ({ id: v, texto, detalle, grupo: 'Ir a', peso: 0, elegir: () => irA(v) })
