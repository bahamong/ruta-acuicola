const TRAZOS = {
  plan: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  escenarios: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  analisis: 'M4 20V4M4 20h16M8 16l4-5 3 3 5-7',
  datos: 'M4 5h16v14H4zM4 10h16M10 10v9',
  modelo: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.6 9.3a2.5 2.5 0 114 2.1c-1 .7-1.6 1.200-1.600 2.300M12 17v.01',
  deshacer: 'M9 14l-5-5 5-5M4 9h10a6 6 0 010 12h-3',
  rehacer: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  compartir: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8',
  luna: 'M20 14.500A8.500 8.500 0 119.500 4a7 7 0 0010.500 10.500z',
  sol: 'M12 16.500a4.500 4.500 0 100-9 4.500 4.500 0 000 9zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600L19 19M5 19l1.400-1.400M17.600 6.400L19 5',
  cerrar: 'M6 6l12 12M18 6L6 18',
  mas: 'M12 5v14M5 12h14',
  menos: 'M5 12h14',
  descargar: 'M12 4v11M8 11l4 4 4-4M5 20h14',
  subir: 'M12 15V4M8 8l4-4 4 4M5 20h14',
  imprimir: 'M7 8V3h10v5M7 17H4V9h16v8h-3M7 14h10v7H7z',
  borrar: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  mover: 'M12 21s-7-6.500-7-11.500a7 7 0 0114 0C19 14.500 12 21 12 21zM12 12a2.500 2.500 0 100-5 2.500 2.500 0 000 5z',
  pausa: 'M9 5v14M15 5v14',
  seguir: 'M8 5l11 7-11 7z',
  atras: 'M15 5l-7 7 7 7',
  buscar: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5',
  abajo: 'M6 9l6 6 6-6',
  ubicacion: 'M12 18.500a6.500 6.500 0 100-13 6.500 6.500 0 000 13zM12 2v3.500M12 18.500V22M2 12h3.500M18.500 12H22M12 14a2 2 0 100-4 2 2 0 000 4z',
  encuadrar: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
} as const
export type NombreIcono = keyof typeof TRAZOS

export function Icono({ n, t = 20 }: { n: NombreIcono; t?: number }) {
  return (
    <svg class="icono" width={t} height={t} viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRAZOS[n]} />
    </svg>
  )
}

/** Las mismas formas que usa el mapa: identifican el tipo sin depender del color. */
export function Marca({ tipo }: { tipo: 'estacion' | 'acopio' | 'mercado' }) {
  return (
    <svg class={`marca ${tipo}`} width="14" height="14" viewBox="-8 -8 16 16" aria-hidden="true">
      {tipo === 'estacion' && <path d="M0-7L7 5.500H-7z" />}
      {tipo === 'acopio' && <rect x="-6" y="-6" width="12" height="12" rx="1.500" />}
      {tipo === 'mercado' && <circle r="6" />}
    </svg>
  )
}

export function Logo() {
  return (
    <svg class="logo" width="38" height="26" viewBox="0 0 38 26" aria-hidden="true">
      <rect width="38" height="26" rx="5" class="logo-placa" />
      <rect x="2" y="2" width="34" height="22" rx="3.500" class="logo-borde" />
      <path d="M8 8l5 5-5 5c0-3 .800-3.800 2.200-5C8.800 11.800 8 11 8 8zM12 13c3-5 11-7 17.500 0-6.500 7-14.500 5-17.500 0z" class="logo-pez" />
      <circle cx="25" cy="11.800" r="1.200" class="logo-ojo" />
    </svg>
  )
}
