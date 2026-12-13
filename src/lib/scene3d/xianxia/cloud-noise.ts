import { DataTexture, LinearFilter, RedFormat, RepeatWrapping, UnsignedByteType } from "three";

const OCTAVES = 5;
const BASE_CELLS = 4;
const AMPLITUDE_DECAY = 0.5;
const MAX_TEXEL = 255;
const HASH_SALT = [127.1, 311.7, 43758.5453] as const;

function latticeValue(cellX: number, cellY: number, period: number, octave: number): number {
  const x = ((cellX % period) + period) % period;
  const y = ((cellY % period) + period) % period;
  const raw = Math.sin(x * HASH_SALT[0] + y * HASH_SALT[1] + octave * 19.19) * HASH_SALT[2];
  return raw - Math.floor(raw);
}

function octaveValue(u: number, v: number, octave: number): number {
  const period = BASE_CELLS * 2 ** octave;
  const x = u * period;
  const y = v * period;
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const easedX = (x - cellX) * (x - cellX) * (3 - 2 * (x - cellX));
  const easedY = (y - cellY) * (y - cellY) * (3 - 2 * (y - cellY));
  const near = latticeValue(cellX, cellY, period, octave) * (1 - easedX) + latticeValue(cellX + 1, cellY, period, octave) * easedX;
  const far = latticeValue(cellX, cellY + 1, period, octave) * (1 - easedX) + latticeValue(cellX + 1, cellY + 1, period, octave) * easedX;
  return near * (1 - easedY) + far * easedY;
}

/**
 * Nền noise fbm tuần hoàn `size`×`size` (một kênh, 0..255) cho lớp mây chuyển cảnh: cộng `OCTAVES` tầng value noise có chu kỳ
 * khít nên lặp lại không thấy mối nối; tất định, không phụ thuộc thời gian.
 */
export function createCloudNoiseData(size: number): Uint8Array {
  const noiseTexels = new Uint8Array(size * size);
  let weightSum = 0;
  for (let octave = 0, weight = 1; octave < OCTAVES; octave++, weight *= AMPLITUDE_DECAY) weightSum += weight;
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      let sum = 0;
      for (let octave = 0, weight = 1; octave < OCTAVES; octave++, weight *= AMPLITUDE_DECAY) sum += weight * octaveValue(column / size, row / size, octave);
      noiseTexels[row * size + column] = Math.round((sum / weightSum) * MAX_TEXEL);
    }
  }
  return noiseTexels;
}

/** Texture lặp từ `createCloudNoiseData`; người gọi dispose. */
export function createCloudNoiseTexture(size: number): DataTexture {
  const texture = new DataTexture(createCloudNoiseData(size), size, size, RedFormat, UnsignedByteType);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Lấy mẫu song tuyến tính có lặp (giống `texture2D` với RepeatWrapping + LinearFilter) tại toạ độ texture `(u, v)`; trả 0..1. */
export function sampleCloudNoise(texels: Uint8Array, size: number, u: number, v: number): number {
  const x = u * size - 0.5;
  const y = v * size - 0.5;
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const fractionX = x - cellX;
  const fractionY = y - cellY;
  const wrap = (index: number): number => ((index % size) + size) % size;
  const at = (column: number, row: number): number => texels[wrap(row) * size + wrap(column)];
  const near = at(cellX, cellY) * (1 - fractionX) + at(cellX + 1, cellY) * fractionX;
  const far = at(cellX, cellY + 1) * (1 - fractionX) + at(cellX + 1, cellY + 1) * fractionX;
  return (near * (1 - fractionY) + far * fractionY) / MAX_TEXEL;
}
