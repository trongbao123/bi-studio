import { createRandom, gaussish, allocParticles, toGeometry, type ParticleBuffers } from "./shared";
import type { BufferGeometry } from "three";

const ARMS = 3;
const RADIUS = 9;

/** Tinh vân xoắn ốc: 3 nhánh, lõi dày, màu violet ở tâm chuyển cyan ở rìa. */
export function createNebulaGeometry(count: number, seed: number): BufferGeometry {
  const rand = createRandom(seed);
  const b: ParticleBuffers = allocParticles(count);
  for (let i = 0; i < count; i++) {
    const radius = Math.pow(rand(), 0.65) * RADIUS;
    const arm = Math.floor(rand() * ARMS);
    const angle = (arm / ARMS) * Math.PI * 2 + radius * 0.5 + gaussish(rand) * (0.25 + radius * 0.05);
    const thickness = 0.9 * (1 - radius / (RADIUS * 1.3));
    b.positions[i * 3] = Math.cos(angle) * radius;
    b.positions[i * 3 + 1] = gaussish(rand) * thickness;
    b.positions[i * 3 + 2] = Math.sin(angle) * radius;
    b.seeds[i * 4] = rand();
    b.seeds[i * 4 + 1] = rand();
    b.seeds[i * 4 + 2] = rand();
    b.seeds[i * 4 + 3] = Math.min(1, Math.max(0, radius / RADIUS + gaussish(rand) * 0.2));
  }
  return toGeometry(b);
}
