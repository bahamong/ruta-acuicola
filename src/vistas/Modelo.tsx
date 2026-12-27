import { usar } from '../estado/almacen'
import { acopios, construirRutas, estaciones, mercados } from '../motor/red'
import { entero } from '../ui/formato'

export default function Modelo() {
  const red = usar((e) => e.red)
  const rutas = construirRutas(red).length
  const dias = red.parametros.dias
  return (
    <article class="pagina texto">
      <h1>Cómo se calcula</h1>
      <p>El pescado sale de las estaciones, pasa por un acopio y llega a los supermercados. Con {estaciones(red).length} estaciones, {acopios(red).length} acopios y {mercados(red).length} supermercados hay {entero(rutas)} rutas posibles. La aplicación decide, a la vez, qué rutas usar, cuántos viajes hacer y qué acopios abrir para ganar lo máximo.</p>

      <h2>Qué se decide</h2>
      <ul>
        <li><b>Toneladas</b> que salen por cada ruta.</li>
        <li><b>Viajes</b> de cada ruta. Siempre son enteros: medio camión cuesta lo mismo que uno lleno.</li>
        <li><b>Acopios</b> que abren. Abrir tiene un costo fijo.</li>
        <li><b>Producto guardado</b> de una noche para otra, al planear varios días.</li>
      </ul>

      <h2>Qué se maximiza</h2>
      <p class="formula">Ganancia = ventas − compra del pescado − transporte − operación de acopios − almacenamiento − multas por faltantes</p>

      <h2>Qué se respeta</h2>
      <ul>
        <li>Ninguna estación entrega más de lo que cosecha ese día.</li>
        <li>Ningún acopio recibe más de su capacidad, y uno cerrado no recibe nada.</li>
        <li>Lo que entra a un acopio, menos la merma, sale o queda guardado.</li>
        <li>Un supermercado no recibe más de lo que pide, ni producto por debajo de su calidad mínima.</li>
        <li>La carga de una ruta cabe en sus viajes y no supera su tope.</li>
        <li>Las vías cerradas no se usan.</li>
      </ul>

      <h2>Cómo se resuelve</h2>
      <p>Es un problema de programación lineal entera mixta, con {entero((rutas * 2 + acopios(red).length * (dias > 1 ? 2 : 1) + mercados(red).length) * dias)} variables para estos datos. Lo resuelve <a href="https://highs.dev">HiGHS</a>, un optimizador escrito en C++ que corre dentro de tu navegador con WebAssembly.</p>
      <ol>
        <li>Primero se permiten fracciones de viaje. Esa versión se resuelve en milésimas de segundo y da un techo: ningún plan real puede ganar más.</li>
        <li>Después se exigen viajes enteros, sin las rutas que el primer paso mostró como muy caras.</li>
      </ol>
      <p>La búsqueda se detiene a los pocos segundos. Por eso el resumen indica cuánto podría mejorar el plan como máximo.</p>

      <h2>Límites</h2>
      <ul>
        <li>Las cifras del ejemplo son supuestos. Reemplázalas por las tuyas antes de tomar decisiones.</li>
        <li>Cada viaje va a un solo destino y vuelve. No se combinan entregas en un mismo recorrido.</li>
        <li>Las distancias se estiman desde la línea recta, salvo que las midas por carretera en <a href="#/datos">Datos</a>.</li>
        <li>La merma depende de los kilómetros y del acopio, no de la hora ni de la temperatura.</li>
      </ul>

      <h2>Privacidad</h2>
      <p>No hay cuentas ni servidor: todo se calcula y se guarda en tu navegador. Solo salen datos si activas las calles del mapa, mides distancias por carretera o compartes un enlace, que lleva la red completa dentro.</p>
    </article>
  )
}
