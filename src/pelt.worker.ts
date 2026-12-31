import { grow } from './pelt';
import { breed, type Beast } from './species';

export interface PeltJob { id: number; kind: Beast; male: boolean; level: number }
const post = self.postMessage as (m: unknown, t: Transferable[]) => void;
self.onmessage = ({ data: { id, kind, male, level } }: MessageEvent<PeltJob>) => {
  const pelt = grow(breed(kind, male), level);
  post({ id, pelt }, Object.values(pelt).map((a: { buffer: ArrayBufferLike }) => a.buffer as ArrayBuffer));
};
