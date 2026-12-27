import { lazy, Suspense } from 'preact/compat'
import { useEffect, useState } from 'preact/hooks'
import { codificar, decodificar } from './datos/enlace'
import {
  avisar, calcular, cambiar, cambiarTema, cargarRed, deshacer, obtener, rehacer, usar, vistaDeDireccion, type Vista,
} from './estado/almacen'
import { Icono, Logo, type NombreIcono } from './ui/Icono'
import { Plan } from './vistas/Plan'

const VISTAS = {
  escenarios: lazy(() => import('./vistas/Escenarios')),
  analisis: lazy(() => import('./vistas/Analisis')),
  datos: lazy(() => import('./vistas/Datos')),
  modelo: lazy(() => import('./vistas/Modelo')),
  informe: lazy(() => import('./vistas/Informe')),
}
const MENU: { v: Vista; texto: string; icono: NombreIcono }[] = [
  { v: 'plan', texto: 'Plan', icono: 'plan' },
  { v: 'escenarios', texto: 'Escenarios', icono: 'escenarios' },
  { v: 'analisis', texto: 'Análisis', icono: 'analisis' },
  { v: 'datos', texto: 'Datos', icono: 'datos' },
  { v: 'modelo', texto: 'Cómo funciona', icono: 'modelo' },
]

export function App() {
  const vista = usar((e) => e.vista)
  const tema = usar((e) => e.tema)
  const error = usar((e) => e.error)
  const Otra = vista === 'plan' ? null : VISTAS[vista]

  useEffect(() => {
    document.documentElement.dataset.tema = tema
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', tema === 'claro' ? '#0b5d43' : '#0f211c')
  }, [tema])
  useEffect(() => {
    calcular()
    const teclas = (e: KeyboardEvent) => {
      const enCampo = e.target instanceof HTMLInputElement && e.target.type !== 'checkbox' && e.target.type !== 'range'
      if (enCampo || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
      e.preventDefault()
      if (e.shiftKey) rehacer()
      else deshacer()
    }
    addEventListener('keydown', teclas)
    return () => removeEventListener('keydown', teclas)
  }, [])

  return (
    <>
      <a class="saltar" href="#contenido" onClick={(e) => { e.preventDefault(); document.getElementById('contenido')?.focus() }}>Saltar al contenido</a>
      <Cabecera vista={vista} />
      <main id="contenido" tabIndex={-1}>
        {error && (
          <div class="error franja" role="alert">
            {error} <button class="boton" onClick={() => calcular()}>Reintentar</button>
          </div>
        )}
        {Otra ? (
          <Suspense fallback={<div class="vacio" role="status">Abriendo…</div>}><Otra /></Suspense>
        ) : (
          <Plan />
        )}
      </main>
      <Aviso />
      <RedCompartida />
    </>
  )
}

function Cabecera({ vista }: { vista: Vista }) {
  const tema = usar((e) => e.tema)
  const calculando = usar((e) => e.calculando)
  const atras = usar((e) => e.deshacer.length)
  const adelante = usar((e) => e.rehacer.length)

  const compartir = async () => {
    const { red, escenarios } = obtener()
    const url = `${location.origin}${location.pathname}#/red/${await codificar(red, escenarios)}`
    try {
      await navigator.clipboard.writeText(url)
      avisar('Enlace copiado. Lleva tu red y tus escenarios.')
    } catch {
      prompt('Copia este enlace:', url)
    }
  }
  return (
    <header class="cabecera">
      <a class="marca-sitio" href="#/plan"><Logo /> <span>Ruta Acuícola</span></a>
      <nav aria-label="Principal">
        {MENU.map((m) => (
          <a key={m.v} href={`#/${m.v}`} aria-current={vista === m.v ? 'page' : undefined}><Icono n={m.icono} /><span>{m.texto}</span></a>
        ))}
      </nav>
      <div class="herramientas">
        <span class="estado" role="status">{calculando ? 'Calculando…' : ''}</span>
        <button class="solo-icono" aria-label="Deshacer" title="Deshacer (Ctrl+Z)" disabled={!atras} onClick={deshacer}><Icono n="deshacer" /></button>
        <button class="solo-icono" aria-label="Rehacer" title="Rehacer (Ctrl+Mayús+Z)" disabled={!adelante} onClick={rehacer}><Icono n="rehacer" /></button>
        <button class="solo-icono" aria-label="Copiar enlace para compartir" title="Copiar enlace para compartir" onClick={compartir}><Icono n="compartir" /></button>
        <button class="solo-icono" aria-label={tema === 'claro' ? 'Usar tema oscuro' : 'Usar tema claro'} title={tema === 'claro' ? 'Tema oscuro' : 'Tema claro'} onClick={cambiarTema}><Icono n={tema === 'claro' ? 'luna' : 'sol'} /></button>
      </div>
    </header>
  )
}

function Aviso() {
  const aviso = usar((e) => e.aviso)
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => cambiar({ aviso: null }), aviso.deshacer ? 8000 : 5000)
    return () => clearTimeout(t)
  }, [aviso])
  return (
    <div class="aviso-zona" role="status">
      {aviso && (
        <div class="aviso">
          <span>{aviso.texto}</span>
          {aviso.deshacer && <button onClick={deshacer}>Deshacer</button>}
          <button aria-label="Cerrar aviso" onClick={() => cambiar({ aviso: null })}><Icono n="cerrar" t={18} /></button>
        </div>
      )}
    </div>
  )
}

/** Al abrir un enlace compartido pregunta antes de reemplazar lo que haya. */
function RedCompartida() {
  const [d, setD] = useState<Awaited<ReturnType<typeof decodificar>> | null>(null)
  const limpiar = () => {
    history.replaceState(null, '', '#/plan')
    cambiar({ vista: vistaDeDireccion() })
  }
  useEffect(() => {
    const mirar = async () => {
      if (!location.hash.startsWith('#/red/')) return
      try {
        setD(await decodificar(location.hash.slice(6)))
      } catch (e) {
        avisar((e as Error).message)
      }
      limpiar()
    }
    mirar()
    addEventListener('hashchange', mirar)
    return () => removeEventListener('hashchange', mirar)
  }, [])
  if (!d) return null
  return (
    <dialog class="dialogo" ref={(x) => { if (x && !x.open) x.showModal() }} onClose={() => setD(null)} aria-labelledby="dlg">
      <h2 id="dlg">Te compartieron una red</h2>
      <p>Tiene {d.red.nodos.length} lugares y {d.escenarios.length} escenarios. Si la abres, reemplaza la que tienes en este navegador. Podrás deshacer el cambio de la red, pero no el de los escenarios.</p>
      <div class="acciones">
        <button class="boton principal" onClick={() => { cargarRed(d.red, d.escenarios, 'Abriste la red compartida.'); setD(null) }}>Abrir la red</button>
        <button class="boton" onClick={() => setD(null)}>Conservar la mía</button>
      </div>
    </dialog>
  )
}
