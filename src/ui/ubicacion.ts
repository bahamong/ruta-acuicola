import L from 'leaflet'
import { useEffect, useRef, useState } from 'preact/hooks'
import { cambiar } from '../estado/almacen'

const ZOOM_CERCA = 16
const FALLA: Record<number, string> = {
  1: 'Tu navegador tiene bloqueada la ubicación. Actívala en los permisos del sitio, junto a la dirección, y toca otra vez el botón.',
  2: 'No se pudo saber dónde estás. Enciende la ubicación del equipo o acércate a una ventana e inténtalo de nuevo.',
  3: 'La ubicación tardó demasiado. Inténtalo de nuevo.',
}

/** Dónde está la persona, siguiéndola mientras se mueve. La posición no sale del navegador. */
export function useUbicacion(mapa: L.Map | null) {
  const [estado, setEstado] = useState<'apagada' | 'buscando' | 'activa'>('apagada')
  const marca = useRef<{ punto: L.Marker; halo: L.Circle } | null>(null)
  const vigia = useRef<number | null>(null)
  const llevar = useRef(false)

  const soltar = () => {
    if (vigia.current !== null) navigator.geolocation.clearWatch(vigia.current)
    vigia.current = null
  }
  const acercar = () => {
    const { punto, halo } = marca.current!
    llevar.current = false
    // Con poca precisión se muestra toda la zona donde podría estar.
    const zoom = Math.min(ZOOM_CERCA, mapa!.getBoundsZoom(halo.getBounds()))
    mapa!.flyTo(punto.getLatLng(), Math.max(zoom, 8), { duration: 1.2, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches })
  }
  const vigilar = () => {
    soltar()
    vigia.current = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const donde = L.latLng(coords.latitude, coords.longitude)
        if (marca.current) {
          marca.current.punto.setLatLng(donde)
          marca.current.halo.setLatLng(donde).setRadius(coords.accuracy)
        } else {
          marca.current = {
            halo: L.circle(donde, { radius: coords.accuracy, className: 'aqui-halo', interactive: false }).addTo(mapa!),
            punto: L.marker(donde, { icon: L.divIcon({ className: 'aqui', iconSize: [20, 20] }), interactive: false, keyboard: false, alt: 'Tu ubicación' }).addTo(mapa!),
          }
        }
        setEstado('activa')
        if (llevar.current) acercar()
      },
      (e) => {
        // Si ya se sabe dónde está, un fallo pasajero no borra el punto.
        if (marca.current && e.code !== 1) return
        soltar()
        quitarMarca()
        setEstado('apagada')
        cambiar({ aviso: { texto: FALLA[e.code] ?? FALLA[2] } })
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 },
    )
  }
  const quitarMarca = () => {
    marca.current?.punto.remove()
    marca.current?.halo.remove()
    marca.current = null
  }

  useEffect(() => {
    if (!mapa) return
    // Con la pestaña oculta el GPS se apaga, para no gastar batería.
    const mirar = () => {
      if (document.hidden) soltar()
      else if (marca.current) vigilar()
    }
    document.addEventListener('visibilitychange', mirar)
    return () => {
      document.removeEventListener('visibilitychange', mirar)
      soltar()
      marca.current = null
    }
  }, [mapa])

  const ir = () => {
    if (!mapa) return
    if (!('geolocation' in navigator)) return cambiar({ aviso: { texto: 'Este navegador no puede dar tu ubicación.' } })
    llevar.current = true
    if (marca.current) return acercar()
    setEstado('buscando')
    vigilar()
  }
  return { estado, ir }
}
