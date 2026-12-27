import { useState } from 'preact/hooks'

const W = 560
const H = 240
const M = { i: 64, d: 26, a: 14, b: 34 }

function marcas(min: number, max: number, n = 4) {
  const bruto = (max - min) / n || 1
  const base = 10 ** Math.floor(Math.log10(bruto))
  const paso = [1, 2, 2.5, 5, 10].map((k) => k * base).find((k) => k >= bruto) ?? bruto
  const v: number[] = []
  for (let x = Math.ceil(min / paso) * paso; x <= max + paso * 1e-6; x += paso) v.push(+x.toFixed(10))
  return v
}

interface PropsCurva {
  puntos: { x: number; y: number }[]
  fx: (v: number) => string
  fy: (v: number) => string
  ejeX: string
  titulo: string
  referencia?: { y: number; texto: string }
  clase?: string
}

/** Línea con cruz y valor al pasar el puntero, tocar o usar las flechas. */
export function Curva({ puntos, fx, fy, ejeX, titulo, referencia, clase = 'mercado' }: PropsCurva) {
  const [i, setI] = useState<number | null>(null)
  const xs = puntos.map((p) => p.x)
  const ys = [...puntos.map((p) => p.y), ...(referencia ? [referencia.y] : [])]
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)]
  const holgura = (Math.max(...ys) - Math.min(...ys)) * 0.08 || 1
  const [y0, y1] = [Math.min(...ys) - holgura, Math.max(...ys) + holgura]
  const px = (v: number) => M.i + ((v - x0) / (x1 - x0 || 1)) * (W - M.i - M.d)
  const py = (v: number) => M.a + (1 - (v - y0) / (y1 - y0)) * (H - M.a - M.b)
  const p = i === null ? null : puntos[i]
  const buscar = (e: PointerEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * W
    let k = 0
    puntos.forEach((q, j) => Math.abs(px(q.x) - x) < Math.abs(px(puntos[k].x) - x) && (k = j))
    setI(k)
  }
  return (
    <figure class="grafico">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${titulo}. De ${fy(puntos[0].y)} a ${fy(puntos.at(-1)!.y)}.`}
        tabIndex={0}
        onPointerMove={buscar}
        onPointerDown={buscar}
        onPointerLeave={() => setI(null)}
        onBlur={() => setI(null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
          e.preventDefault()
          setI((k) => Math.max(0, Math.min(puntos.length - 1, (k ?? -1) + (e.key === 'ArrowRight' ? 1 : -1))))
        }}
      >
        {marcas(y0, y1).map((v) => (
          <g key={v}>
            <line class="rejilla" x1={M.i} x2={W - M.d} y1={py(v)} y2={py(v)} />
            <text class="eje" x={M.i - 8} y={py(v) + 4} text-anchor="end">{fy(v)}</text>
          </g>
        ))}
        {marcas(x0, x1, 5).map((v) => (
          <text key={v} class="eje" x={px(v)} y={H - 14} text-anchor="middle">{fx(v)}</text>
        ))}
        {referencia && (
          <>
            <line class="referencia" x1={M.i} x2={W - M.d} y1={py(referencia.y)} y2={py(referencia.y)} />
            <text class="eje fuerte" x={W - M.d} y={py(referencia.y) + 15} text-anchor="end">{referencia.texto}</text>
          </>
        )}
        <polyline class={`curva ${clase}`} points={puntos.map((q) => `${px(q.x)},${py(q.y)}`).join(' ')} />
        {p && (
          <>
            <line class="cruz" x1={px(p.x)} x2={px(p.x)} y1={M.a} y2={H - M.b} />
            <circle class={`punto ${clase}`} cx={px(p.x)} cy={py(p.y)} r="5" />
          </>
        )}
      </svg>
      <figcaption aria-live="polite">{p ? <><b>{fy(p.y)}</b> con {ejeX} {fx(p.x)}</> : ejeX[0].toUpperCase() + ejeX.slice(1)}</figcaption>
    </figure>
  )
}

export function Histograma({ valores, f, marcasX }: { valores: number[]; f: (v: number) => string; marcasX: { v: number; texto: string }[] }) {
  const [sobre, setSobre] = useState<number | null>(null)
  const N = 22
  const [min, max] = [Math.min(...valores), Math.max(...valores)]
  const paso = (max - min) / N || 1
  const cuenta = new Array<number>(N).fill(0)
  for (const v of valores) cuenta[Math.min(N - 1, Math.floor((v - min) / paso))]++
  const alto = Math.max(...cuenta)
  const px = (v: number) => 12 + ((v - min) / (max - min || 1)) * (W - 24)
  const ancho = (W - 24) / N
  return (
    <figure class="grafico">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Distribución de la ganancia. ${marcasX.map((m) => `${m.texto} ${f(m.v)}`).join(', ')}.`}>
        {cuenta.map((n, i) => {
          const h = (n / alto) * (H - 92)
          return (
            <g key={i} onPointerEnter={() => setSobre(i)} onPointerLeave={() => setSobre(null)}>
              <rect class="toque" x={12 + i * ancho} y={0} width={ancho} height={H} />
              {n > 0 && <path class={`barra ${sobre === i ? 'activa' : ''}`} d={barra(12 + i * ancho + 1, H - 34 - h, ancho - 2, h)} />}
            </g>
          )
        })}
        <line class="base" x1="12" x2={W - 12} y1={H - 34} y2={H - 34} />
        {marcasX.map((m, i) => {
          const x = px(m.v)
          const lado = i === 0 ? 'start' : i === marcasX.length - 1 ? 'end' : 'middle'
          return (
            <g key={m.texto}>
              <line class="referencia" x1={x} x2={x} y1={42} y2={H - 34} />
              <text class="eje" x={x} y={16} text-anchor={lado}>{m.texto}</text>
              <text class="eje fuerte" x={x} y={34} text-anchor={lado}>{f(m.v)}</text>
            </g>
          )
        })}
        <text class="eje" x="12" y={H - 14}>{f(min)}</text>
        <text class="eje" x={W - 12} y={H - 14} text-anchor="end">{f(max)}</text>
      </svg>
      <figcaption>
        {sobre === null ? 'Ganancia de cada día simulado' : <><b>{cuenta[sobre]}</b> de {valores.length} días entre {f(min + sobre * paso)} y {f(min + (sobre + 1) * paso)}</>}
      </figcaption>
    </figure>
  )
}
function barra(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, h, w / 2)
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}z`
}

/** Barras horizontales con el valor escrito. `rango` pinta de un extremo al otro del cero. */
export function Barras({ filas, f, titulo, columnas }: {
  filas: { id: string; nombre: string; valor: number; otro?: number; alPulsar?: () => void }[]
  f: (v: number) => string
  titulo: string
  columnas?: [string, string]
}) {
  const todos = filas.flatMap((x) => [x.valor, x.otro ?? 0])
  const [min, max] = [Math.min(0, ...todos), Math.max(0, ...todos)]
  const pc = (v: number) => ((v - min) / (max - min || 1)) * 100
  return (
    <table class="barras">
      <caption class="solo-lector">{titulo}</caption>
      {columnas && <thead><tr><td /><td /><th scope="col" class="num">{columnas[0]}</th><th scope="col" class="num">{columnas[1]}</th></tr></thead>}
      <tbody>
        {filas.map((x) => (
          <tr key={x.id}>
            <th scope="row">{x.alPulsar ? <button class="enlace" onClick={x.alPulsar}>{x.nombre}</button> : x.nombre}</th>
            <td class="pista" aria-hidden="true">
              {[x.valor, x.otro].map((v) => v !== undefined && Math.abs(v) > 0 && (
                <i class={v < 0 ? 'baja' : 'sube'} style={{ left: `${pc(Math.min(0, v))}%`, width: `${pc(Math.abs(v) + min)}%` }} />
              ))}
              <b style={{ left: `${pc(0)}%` }} />
            </td>
            <td class="num">{f(x.valor)}</td>
            {x.otro !== undefined && <td class="num">{f(x.otro)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
