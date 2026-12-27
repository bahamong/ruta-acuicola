import iniciarHighs from 'highs'
import { expect, it } from 'vitest'
import { sinAbastecer } from './colombia'

it('cada municipio se abastece (parte 1 de 3)', async () => expect(sinAbastecer(await iniciarHighs(), 0)).toEqual([]), 60_000)
