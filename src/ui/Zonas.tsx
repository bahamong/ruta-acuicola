import { useState } from 'preact/hooks'
import { catalogo } from '../datos/nacional'
import { abrir, cambiar, duplicarRed, eliminarRed, nombreZona, renombrarRed, restablecerZona, usar } from '../estado/almacen'
import { CampoBusqueda } from './Buscador'
import { CampoTexto } from './Campo'
import { Dialogo } from './Dialogo'
import { entero } from './formato'
import { Icono } from './Icono'

/** Elegir qué se planea: todo el país, unos departamentos, un municipio por dentro, o una red guardada. */
export function Zonas() {
  const id = usar((e) => e.id)
  const nombre = usar((e) => e.nombre)
  const cambiada = usar((e) => e.cambiada)
  const redes = usar((e) => e.redes)
  const ambito = usar((e) => e.red.ambito)
  const c = catalogo()
  const [elegidos, setElegidos] = useState<string[]>(ambito?.tipo === 'departamentos' ? ambito.codigos : [])
  const [borrar, setBorrar] = useState<string | null>(null)
  const cerrar = () => cambiar({ panel: null })
  const alternar = (x: string) => setElegidos(elegidos.includes(x) ? elegidos.filter((y) => y !== x) : [...elegidos, x])
  const zona = id.startsWith('zona:')

  return (
    <Dialogo titulo="Elegir zona o red" clase="zonas" alCerrar={cerrar}>
      <button class="solo-icono zonas-cerrar" aria-label="Cerrar" onClick={cerrar}><Icono n="cerrar" /></button>
      <section>
        <h2>Qué zona quieres planear</h2>
        <button class="zona-pais" aria-pressed={id === 'zona:pais'} onClick={() => abrir({ tipo: 'pais' })}>
          <strong>Toda Colombia</strong>
          <span>{entero(c.mun.codigo.length)} municipios y {c.departamentos.length - 1} departamentos</span>
        </button>
        <h3>Un municipio, con sus tiendas y centros poblados</h3>
        <CampoBusqueda grupos={['Municipios', 'Centros poblados']} porGrupo={6} ejemplo="Escribe un municipio o un pueblo" alElegir={cerrar} />
        <h3>Uno o varios departamentos</h3>
        <div class="deptos" role="group" aria-label="Departamentos">
          {[...c.departamentos].sort((a, b) => a[1].localeCompare(b[1], 'es')).map(([x, n]) => (
            <button key={x} aria-pressed={elegidos.includes(x)} onClick={() => alternar(x)}>{n}</button>
          ))}
        </div>
        <div class="acciones-fijas"><button class="boton principal" disabled={!elegidos.length} onClick={() => abrir({ tipo: 'departamentos', codigos: elegidos.toSorted() })}>
          {elegidos.length ? `Abrir ${nombreZona({ tipo: 'departamentos', codigos: elegidos.toSorted() })}` : 'Elige un departamento'}
        </button></div>
      </section>
      <section>
        <h2>Tus redes</h2>
        <div class="red-abierta">
          <CampoTexto key={id} etiqueta="Red abierta" valor={nombre} alCambiar={renombrarRed} />
          <div class="acciones">
            <button class="boton" onClick={() => void duplicarRed()}>Guardar una copia</button>
            {zona && cambiada && <button class="boton" onClick={() => { cerrar(); void restablecerZona() }}>Volver a los datos reales</button>}
          </div>
        </div>
        {redes.length ? (
          <ul class="redes">
            {redes.map((r) => (
              <li key={r.id}>
                <button class="red-guardada" aria-current={r.id === id} onClick={() => (r.id === id ? cerrar() : void abrir(r.id))}>
                  <strong>{r.nombre}</strong>
                  <small>{entero(r.lugares)} lugares, {r.id === id ? 'abierta ahora' : `del ${new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long' }).format(r.fecha)}`}</small>
                </button>
                {borrar === r.id ? (
                  <button class="boton peligro" onClick={() => { setBorrar(null); void eliminarRed(r.id) }}>Sí, eliminar</button>
                ) : (
                  <button class="solo-icono" aria-label={`Eliminar ${r.nombre}`} onClick={() => setBorrar(r.id)}><Icono n="borrar" t={18} /></button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p class="nota">Cuando cambies un dato, la zona se guarda aquí sola. Se queda en este navegador.</p>
        )}
      </section>
    </Dialogo>
  )
}
