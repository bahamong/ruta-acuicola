/// <reference lib="webworker" />
// Los cálculos corren aquí, fuera del hilo de la interfaz.
import iniciarHighs, { type Highs } from 'highs'
import highsWasm from 'highs/runtime?url'
import { cargarPais } from '../datos/nacional'
import { genetico } from '../motor/genetico'
import { candidatas } from '../motor/inversion'
import { capacidadMaxima, gananciaEstimada, mejorPlan } from '../motor/resolver'
import type { Mensaje, Respuesta } from './cliente'

let highs: Promise<Highs> | undefined
const motor = () => (highs ??= iniciarHighs({ locateFile: () => highsWasm }))

async function atender(m: Mensaje): Promise<unknown> {
  // Las distancias salen de la red vial del país.
  const [h, pais] = await Promise.all([motor(), cargarPais()])
  switch (m.tipo) {
    case 'plan':
      return mejorPlan(h, m.red, m.guia)
    case 'estimar':
      return m.redes.map((r) => gananciaEstimada(h, r))
    case 'capacidad':
      return capacidadMaxima(h, m.red)
    case 'inversiones':
      return candidatas(h, pais, m.red, m.toneladas)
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
