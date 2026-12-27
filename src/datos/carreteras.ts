import { acopios, estaciones, idRuta, mercados } from '../motor/red'
import type { Nodo, Red } from '../motor/tipos'

// Servicio público y gratuito de OSRM, con datos de OpenStreetMap.
const OSRM = 'https://router.project-osrm.org/table/v1/driving/'
const MAX_LUGARES = 100

async function tabla(desde: Nodo[], hacia: Nodo[]): Promise<Record<string, number>> {
  const coordenadas = [...desde, ...hacia].map((n) => `${n.lng.toFixed(5)},${n.lat.toFixed(5)}`).join(';')
  const origenes = desde.map((_, i) => i).join(';')
  const destinos = hacia.map((_, i) => i + desde.length).join(';')
  const res = await fetch(
    `${OSRM}${coordenadas}?annotations=distance&sources=${origenes}&destinations=${destinos}`,
    { signal: AbortSignal.timeout(20_000) },
  )
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const d = (await res.json()) as { code: string; distances?: (number | null)[][] }
  if (d.code !== 'Ok' || !d.distances) throw new Error(d.code)
  const km: Record<string, number> = {}
  desde.forEach((o, i) =>
    hacia.forEach((x, j) => {
      const m = d.distances![i][j]
      if (m !== null) km[idRuta(o.id, x.id)] = Math.max(1, Math.round(m / 100) / 10)
    }),
  )
  return km
}

/** Mide todas las rutas por carretera. */
export async function medirPorCarretera(red: Red): Promise<Record<string, number>> {
  const [E, A, M] = [estaciones(red), acopios(red), mercados(red)]
  if (Math.max(E.length, M.length) + A.length > MAX_LUGARES) {
    throw new Error(`El servicio de carreteras admite hasta ${MAX_LUGARES} lugares a la vez.`)
  }
  try {
    return { ...(await tabla(E, A)), ...(await tabla(A, M)) }
  } catch {
    throw new Error('El servicio de carreteras no respondió. Las distancias no cambiaron; inténtalo más tarde.')
  }
}
