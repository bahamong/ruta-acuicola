"""Listas de enteros en pocos bytes. El navegador las abre con `src/datos/binario.ts`."""

import gzip

import numpy as np


def varint(v):
    """Enteros con signo en 1 a 5 bytes: los pequeños, que son casi todos, ocupan uno."""
    v = np.asarray(v, 'i8')
    z = ((v << 1) ^ (v >> 63)).astype('u8')
    b = np.stack([(z >> np.uint64(7 * i)) & np.uint64(127) for i in range(5)], 1).astype('u1')
    largo = np.maximum(1, 5 - (b[:, ::-1] != 0).argmax(1)) * (z > 0) + (z == 0)
    k = np.arange(5)
    b |= ((k < largo[:, None] - 1) * 128).astype('u1')
    return b[k < largo[:, None]].tobytes()


def dif(v):
    return np.diff(v, prepend=0)


def empacar(partes):
    return gzip.compress(b''.join(varint(p) for p in partes), 9, mtime=0)
