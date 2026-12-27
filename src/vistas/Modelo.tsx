import { usar } from '../estado/almacen'
import { acopios, construirRutas, estaciones, mercados } from '../motor/red'
import { entero, plural } from '../ui/formato'

const REPO = 'https://github.com/bahamong/ruta-acuicola/blob/main/docs/datos.md'

export default function Modelo() {
  const red = usar((e) => e.red)
  const viajes = red.parametros.flete === 'viajes'
  return (
    <article class="pagina texto">
      <h1>Cómo funciona</h1>
      <p>El pescado sale de las granjas, pasa por un acopio y llega a los mercados. La red abierta tiene {plural(estaciones(red).length, 'zona de granjas', 'zonas de granjas')}, {plural(acopios(red).length, 'acopio', 'acopios')} y {plural(mercados(red).length, 'mercado', 'mercados')}, unidos por {entero(construirRutas(red).length)} rutas posibles. La aplicación decide qué rutas usar, cuánto llevar por cada una y qué acopios abrir para ganar lo máximo.</p>

      <h2 id="datos">De dónde salen los datos</h2>
      <p>Cada lugar indica si su cifra es <b>oficial</b> o <b>estimada</b>. Es oficial cuando se publica para ese lugar. Es estimada cuando se calculó con cifras oficiales más amplias, porque nadie publica, por ejemplo, cuánto pescado se vende en cada pueblo.</p>
      <ul>
        <li><b>Municipios, centros poblados y población:</b> DANE, con la proyección de 2026.</li>
        <li><b>Cosecha:</b> producción de 2023 por departamento, del Ministerio de Agricultura, repartida entre municipios con los registros de la AUNAP y del SIPSA. No incluye lo que se exporta.</li>
        <li><b>Pedidos:</b> población por el consumo medio de pescado de cultivo en el país, 3,5 kg al año.</li>
        <li><b>Precios y volumen de las centrales:</b> SIPSA, del DANE, entre diciembre de 2025 y noviembre de 2026.</li>
        <li><b>Plantas certificadas:</b> INVIMA.</li>
        <li><b>Fletes:</b> despachos de pescado del Ministerio de Transporte, llevados a precios de noviembre de 2026.</li>
        <li><b>Vías y tiendas:</b> Overture Maps y OpenStreetMap.</li>
      </ul>
      <p>La merma, el costo de operar los acopios, las multas, el CO₂ y los recargos por río, mar o avión son supuestos. Cámbialos en <a href="#/datos">Datos</a> si tienes los tuyos. El detalle completo está en <a href={REPO}>las fuentes y los cálculos</a>.</p>

      <h2>Qué se maximiza</h2>
      <p class="formula">Ganancia = ventas − compra del pescado − transporte − operación de acopios − almacenamiento − multas por faltantes</p>

      <h2>Qué se respeta</h2>
      <ul>
        <li>Ninguna granja entrega más de lo que cosecha ese día.</li>
        <li>Ningún acopio recibe más de su cupo, y uno cerrado no recibe nada.</li>
        <li>Lo que entra a un acopio, menos la merma, sale o queda guardado.</li>
        <li>Un mercado no recibe más de lo que pide, ni producto por debajo de su calidad mínima.</li>
        <li>Nadie pasa por una vía o un municipio cerrados.</li>
      </ul>

      <h2>Cómo se paga el transporte</h2>
      <p>{viajes ? 'Esta red paga viajes completos: medio camión cuesta lo mismo que uno lleno.' : 'En esta red cada carga paga la parte del camión que ocupa, como cuando un transportador lleva producto de varios.'} Se cambia en <a href="#/datos">Datos</a>. Con viajes completos el cálculo es más difícil, así que solo está disponible hasta 300 lugares.</p>

      <h2>Cómo se resuelve</h2>
      <p>Es un problema de programación lineal entera mixta. Lo resuelve <a href="https://highs.dev">HiGHS</a>, un optimizador escrito en C++ que corre dentro de tu navegador con WebAssembly.</p>
      <ol>
        <li>Primero busca el camino más rápido entre cada par de lugares: por las carreteras del país entre municipios y por las calles, con su sentido, dentro de cada uno.</li>
        <li>Luego resuelve una versión que admite acopios abiertos a medias. Empieza con las rutas más baratas y agrega las demás solo si ayudan. El resultado es un techo: ningún plan real puede ganar más.</li>
        <li>Al final decide qué acopios abren del todo y, si se pagan viajes completos, cuántos hacen falta.</li>
      </ol>
      <p>La búsqueda se detiene tras un número fijo de pasos, así que da el mismo resultado en un equipo rápido o en uno lento.</p>

      <h2>Límites</h2>
      <ul>
        <li>El plan muestra lo que convendría con una sola coordinación para toda la red. No describe cómo se mueve hoy el pescado.</li>
        <li>Cada viaje va a un solo destino y vuelve. No se combinan entregas en un mismo recorrido.</li>
        <li>Las especies se tratan como una sola canasta de tilapia, cachama y trucha.</li>
        <li>Las rutas salen de mapas abiertos: pueden no saber de una obra, un derrumbe o una calle nueva, y no miran el tráfico. Sin conexión, lo que falte medir dentro de un municipio se estima en línea recta.</li>
        <li>Los análisis y la inversión admiten acopios abiertos a medias: muestran tendencias, no cuentas exactas.</li>
      </ul>

      <h2>Privacidad</h2>
      <p>No hay cuentas ni servidor: todo se calcula y se guarda en tu navegador. Al acercarte, el mapa pide las calles de la zona que miras a OpenFreeMap, que por eso sabe qué zona es; se apaga en la casilla Calles. Tu ubicación solo se usa si tocas el botón, y nunca se guarda ni se envía. Un enlace compartido lleva dentro tus cambios.</p>
    </article>
  )
}
