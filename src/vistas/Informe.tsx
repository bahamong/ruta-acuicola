import { usar } from '../estado/almacen'
import { Cuentas } from '../ui/Cuentas'
import { Diagrama } from '../ui/Diagrama'
import { cambioDinero, decimal, describir, dinero, DIAS, entero, nombreDe, porciento, toneladas } from '../ui/formato'
import { Icono } from '../ui/Icono'
import { Letrero } from '../ui/Letrero'

/** Más filas no se leen en papel: el resto está en el CSV. */
const MAX_FILAS = 150

export default function Informe() {
  const base = usar((e) => e.base)
  const red = usar((e) => e.red)
  const escenarios = usar((e) => e.escenarios)
  const planes = usar((e) => e.planes)
  if (!base || base.red !== red) return <div class="vacio" role="status">Actualizando el plan…</div>
  const { plan } = base
  const varios = red.parametros.dias > 1
  const envios = plan.envios.length > MAX_FILAS ? [...plan.envios].sort((a, b) => b.sale - a.sale) : plan.envios
  return (
    <article class="pagina informe">
      <div class="acciones no-imprimir">
        <button class="boton principal" onClick={() => print()}><Icono n="imprimir" t={18} /> Imprimir o guardar en PDF</button>
      </div>
      <h1>Plan de distribución</h1>
      <p>{new Intl.DateTimeFormat('es-CO', { dateStyle: 'long' }).format(new Date())}</p>
      <div class="informe-inicio">
        <Letrero c={base} titulo={varios ? `Plan de ${red.parametros.dias} días` : 'Plan del día'} espera={false} />
        <div>
          <h2>Cuentas</h2>
          <Cuentas c={plan.cuentas} />
          <p>{entero(Math.ceil(plan.viajes))} viajes, {entero(plan.km)} km y {decimal(plan.co2 / 1000)} t de CO₂.</p>
        </div>
      </div>
      <h2>Flujo de producto{varios && ', lunes'}</h2>
      <Diagrama c={base} />
      {escenarios.length > 0 && (
        <>
          <h2>Escenarios</h2>
          <table class="comparar">
            <thead><tr><th scope="col">Escenario</th><th scope="col">Condiciones</th><th scope="col" class="num">Ganancia</th><th scope="col" class="num">Cambio</th><th scope="col" class="num">Pedidos</th></tr></thead>
            <tbody>
              {escenarios.map((e) => {
                const r = planes[e.id]
                const listo = r?.escenario === e && r.origen === red
                return (
                  <tr key={e.id}>
                    <th scope="row">{e.nombre}</th>
                    <td>{describir(red, e).join('. ') || 'Sin cambios'}</td>
                    <td class="num">{listo ? dinero(r.plan.cuentas.ganancia) : 'Calculando…'}</td>
                    <td class="num">{listo ? cambioDinero(r.plan.cuentas.ganancia - plan.cuentas.ganancia) : ''}</td>
                    <td class="num">{listo ? porciento(r.plan.pedido ? r.plan.entregado / r.plan.pedido : 1) : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      <h2>Despachos</h2>
      <table class="comparar">
        <thead><tr>{varios && <th scope="col">Día</th>}<th scope="col">Desde</th><th scope="col">Hacia</th><th scope="col" class="num">Viajes</th><th scope="col" class="num">Salen</th><th scope="col" class="num">Costo</th></tr></thead>
        <tbody>
          {envios.slice(0, MAX_FILAS).map((e) => {
            const [de, a] = e.ruta.split('>')
            return (
              <tr key={`${e.dia}${e.ruta}`}>
                {varios && <td>{DIAS[e.dia]}</td>}
                <td>{nombreDe(red, de)}</td>
                <td>{nombreDe(red, a)}</td>
                <td class="num">{decimal(e.viajes)}</td>
                <td class="num">{toneladas(e.sale)}</td>
                <td class="num">{dinero(e.costo)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {envios.length > MAX_FILAS && <p class="nota">Se muestran los {MAX_FILAS} despachos más grandes de {entero(envios.length)}. El plan completo se descarga en CSV desde la vista Plan.</p>}
    </article>
  )
}
