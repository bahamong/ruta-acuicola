/// <reference lib="webworker" />
// Los cálculos corren aquí, fuera del hilo de la interfaz.
import iniciarHighs, { type Highs } from 'highs'
import highsWasm from 'highs/runtime?url'
import { genetico } from '../motor/genetico'
import { capacidadMaxima, gananciaEstimada, mejorPlan } from '../motor/resolver'
import type { Mensaje, Respuesta } from './cliente'

let highs: Promise<Highs> | undefined
const motor = () => (highs ??= iniciarHighs({ locateFile: () => highsWasm }))

async function atender(m: Mensaje): Promise<unknown> {
  switch (m.tipo) {
    case 'plan':
      return mejorPlan(await motor(), m.red)
    case 'estimar': {
      const h = await motor()
      return m.redes.map((r) => gananciaEstimada(h, r).ganancia)
    }
    case 'capacidad':
      return capacidadMaxima(await motor(), m.red)
    case 'genetico':
      return genetico(m.red)
  }
}

self.onmessage = async ({ data }: MessageEvent<Mensaje>) => {
  let r: Respuesta
  try {
    r = { ok: true, datos: await atender(data) }
  } catch (e) {
    r = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  self.postMessage(r)
}
