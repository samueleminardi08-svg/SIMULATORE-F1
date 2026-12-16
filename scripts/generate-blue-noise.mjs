/**
 * Generates a deterministic 128x128 toroidal spatial blue-noise tile (`Uint8Array` of 16,384 bytes)
 * using Ulichney's Void-and-Cluster algorithm and writes `public/assets/sky/blue-noise-128.bin`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SIZE = 128;
const COUNT = SIZE * SIZE;
const SIGMA = 1.5;
const KERNEL_RADIUS = 6;
const KERNEL_SPAN = KERNEL_RADIUS * 2 + 1;
const SEED = 0x46313236; // 'F126'

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildGaussianKernel() {
  const kernel = new Float32Array(KERNEL_SPAN * KERNEL_SPAN);
  const invTwoSigmaSq = 1 / (2 * SIGMA * SIGMA);
  for (let dy = -KERNEL_RADIUS; dy <= KERNEL_RADIUS; dy++) {
    for (let dx = -KERNEL_RADIUS; dx <= KERNEL_RADIUS; dx++) {
      const distSq = dx * dx + dy * dy;
      const w = distSq === 0 ? 0 : Math.exp(-distSq * invTwoSigmaSq);
      kernel[(dy + KERNEL_RADIUS) * KERNEL_SPAN + (dx + KERNEL_RADIUS)] = w;
    }
  }
  return kernel;
}

function addEnergy(energy, idx, delta, kernel) {
  const cx = idx & (SIZE - 1);
  const cy = idx >> 7;
  let k = 0;
  for (let dy = -KERNEL_RADIUS; dy <= KERNEL_RADIUS; dy++) {
    const y = (cy + dy + SIZE) & (SIZE - 1);
    const rowOffset = y * SIZE;
    for (let dx = -KERNEL_RADIUS; dx <= KERNEL_RADIUS; dx++) {
      const x = (cx + dx + SIZE) & (SIZE - 1);
      energy[rowOffset + x] += delta * kernel[k++];
    }
  }
}

function findExtreme(energy, grid, targetState, wantMax) {
  let bestIdx = -1;
  let bestVal = wantMax ? -Infinity : Infinity;
  for (let i = 0; i < COUNT; i++) {
    if (grid[i] !== targetState) continue;
    const v = energy[i];
    if (wantMax ? v > bestVal : v < bestVal) {
      bestVal = v;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function generateBlueNoiseTile() {
  const rand = mulberry32(SEED);
  const kernel = buildGaussianKernel();
  const initialOnes = Math.floor(COUNT * 0.1);

  const grid = new Uint8Array(COUNT);
  const energy = new Float32Array(COUNT);

  // Stratified seeded prototype (~10% density)
  const indices = new Uint32Array(COUNT);
  for (let i = 0; i < COUNT; i++) indices[i] = i;
  for (let i = COUNT - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }
  for (let i = 0; i < initialOnes; i++) {
    const idx = indices[i];
    grid[idx] = 1;
    addEnergy(energy, idx, 1, kernel);
  }

  // Relax initial prototype by swapping tightest cluster with widest void
  for (let iter = 0; iter < COUNT; iter++) {
    const tightest = findExtreme(energy, grid, 1, true);
    grid[tightest] = 0;
    addEnergy(energy, tightest, -1, kernel);

    const widest = findExtreme(energy, grid, 0, false);
    if (widest === tightest) {
      grid[tightest] = 1;
      addEnergy(energy, tightest, 1, kernel);
      break;
    }
    grid[widest] = 1;
    addEnergy(energy, widest, 1, kernel);
  }

  const ranks = new Uint16Array(COUNT);

  // Phase 1: remove initial ones down to 0
  {
    const g = grid.slice();
    const e = energy.slice();
    for (let rank = initialOnes - 1; rank >= 0; rank--) {
      const idx = findExtreme(e, g, 1, true);
      g[idx] = 0;
      addEnergy(e, idx, -1, kernel);
      ranks[idx] = rank;
    }
  }

  // Phase 2 & 3: fill remaining zeros from initialOnes up to COUNT - 1
  {
    const g = grid.slice();
    const e = energy.slice();
    for (let rank = initialOnes; rank < COUNT; rank++) {
      const idx = findExtreme(e, g, 0, false);
      g[idx] = 1;
      addEnergy(e, idx, 1, kernel);
      ranks[idx] = rank;
    }
  }

  const bytes = new Uint8Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    bytes[i] = Math.min(255, Math.floor((ranks[i] * 256) / COUNT));
  }
  return bytes;
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const outPath = path.resolve(__dirname, '../public/assets/sky/blue-noise-128.bin');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const t0 = performance.now();
  const bytes = generateBlueNoiseTile();
  fs.writeFileSync(outPath, bytes);
  const dt = (performance.now() - t0).toFixed(0);
  console.log(`Generated ${outPath} (${bytes.length} bytes) in ${dt} ms`);
}
