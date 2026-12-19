// Skylark Isle terrain: a deterministic procedural island heightfield with a
// lake, harbour town, pine forest, snow peaks and one grass-green airfield.
// Everything is generated from a fixed seed, so every pilot flies the same
// island and screenshots are reproducible.

export const WORLD_SIZE = 15000;
export const WATER_LEVEL = 3;
export const RUNWAY = {
  x: 0, z: 0, length: 950, width: 46, elevation: 24, headingDeg: 360,
};
export const LAKE = { x: -1550, z: -950, radius: 1020 };
export const TOWN = { x: 860, z: -60, radius: 520 };
export const PEAKS = [
  { x: 2150, z: -2350, height: 560, radius: 1350 },
  { x: -2650, z: -2650, height: 500, radius: 1250 },
  { x: 250, z: -3350, height: 640, radius: 1500 },
  { x: 3050, z: -350, height: 420, radius: 1050 },
  { x: -3300, z: 650, height: 380, radius: 1100 },
  { x: -2100, z: 2550, height: 320, radius: 1000 },
  { x: 2600, z: 2100, height: 300, radius: 950 },
];

// Small deterministic PRNG so the island never changes between visits.
export function makeSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hashLattice(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) >>> 0;
  h = ((h ^ (h >> 13)) * 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hashLattice(ix, iz), b = hashLattice(ix + 1, iz);
  const c = hashLattice(ix, iz + 1), d = hashLattice(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export function fractalNoise(x, z, octaves) {
  let value = 0, amplitude = 0.55, frequency = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    value += smoothNoise(x * frequency, z * frequency) * amplitude;
    total += amplitude;
    amplitude *= 0.52;
    frequency *= 2.13;
  }
  return value / total;
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function smoothstep(edge0, edge1, v) {
  const t = clamp01((v - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
function blendToward(current, target, weight) {
  return current + (target - current) * clamp01(weight);
}

// Analytic island height before it is baked into the lookup grid.
function rawIslandHeight(x, z) {
  const distFromCentre = Math.hypot(x, z);
  // Rolling pasture and moorland.
  let h = 14 + fractalNoise(x / 1500 + 7.3, z / 1500 - 2.1, 4) * 78;
  h += fractalNoise(x / 420 - 3.7, z / 420 + 5.9, 3) * 16;
  // Mountain massifs.
  for (const peak of PEAKS) {
    const d = Math.hypot(x - peak.x, z - peak.z) / peak.radius;
    if (d < 1.6) {
      const ridge = Math.max(0, 1 - d * d);
      const crag = 0.78 + fractalNoise(x / 380 + peak.x, z / 380, 3) * 0.45;
      h += peak.height * ridge * ridge * crag;
    }
  }
  // River valley down the west side: the canyon-run course.
  const valleyX = -1480 + Math.sin(z / 900) * 260;
  const valleyDist = Math.abs(x - valleyX);
  if (z > -700 && z < 2700) {
    const carve = smoothstep(620, 120, valleyDist);
    h = blendToward(h, 26 + fractalNoise(z / 500, 4.4, 2) * 10, carve * 0.82);
  }
  // The lake basin, north-west.
  const lakeDist = Math.hypot(x - LAKE.x, z - LAKE.z);
  const lakeWeight = smoothstep(LAKE.radius, LAKE.radius * 0.55, lakeDist);
  h = blendToward(h, -9, lakeWeight);
  // Island falloff into the sea.
  const coast = smoothstep(6100, 3600, distFromCentre);
  h = blendToward(-16, h, coast);
  // Airfield plateau and town bench are flattened for buildings and wheels.
  const runwayDx = Math.max(0, Math.abs(x - RUNWAY.x) - 130);
  const runwayDz = Math.max(0, Math.abs(z - RUNWAY.z) - 620);
  const runwayWeight = smoothstep(420, 40, Math.hypot(runwayDx, runwayDz));
  h = blendToward(h, RUNWAY.elevation, runwayWeight);
  const townDist = Math.hypot(x - TOWN.x, z - TOWN.z);
  h = blendToward(h, 31, smoothstep(TOWN.radius + 260, TOWN.radius * 0.5, townDist));
  // Patchwork farm plain south-east of the strip.
  const farmDist = Math.hypot(x - 1250, z - 1500);
  h = blendToward(h, 27, smoothstep(1500, 500, farmDist) * 0.75);
  return h;
}

// Baked height grid: fast bilinear sampling for physics and rendering.
const GRID_N = 301;
const GRID_STEP = WORLD_SIZE / (GRID_N - 1);
const heightGrid = new Float32Array(GRID_N * GRID_N);

export function buildIslandTerrain() {
  for (let iz = 0; iz < GRID_N; iz++) {
    for (let ix = 0; ix < GRID_N; ix++) {
      const x = -WORLD_SIZE / 2 + ix * GRID_STEP;
      const z = -WORLD_SIZE / 2 + iz * GRID_STEP;
      heightGrid[iz * GRID_N + ix] = rawIslandHeight(x, z);
    }
  }
}

export function terrainHeightAt(x, z) {
  const gx = clamp01((x + WORLD_SIZE / 2) / WORLD_SIZE) * (GRID_N - 1);
  const gz = clamp01((z + WORLD_SIZE / 2) / WORLD_SIZE) * (GRID_N - 1);
  const ix = Math.min(GRID_N - 2, Math.floor(gx));
  const iz = Math.min(GRID_N - 2, Math.floor(gz));
  const fx = gx - ix, fz = gz - iz;
  const a = heightGrid[iz * GRID_N + ix];
  const b = heightGrid[iz * GRID_N + ix + 1];
  const c = heightGrid[(iz + 1) * GRID_N + ix];
  const d = heightGrid[(iz + 1) * GRID_N + ix + 1];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

export function terrainSlopeAt(x, z) {
  const e = 26;
  const dx = terrainHeightAt(x + e, z) - terrainHeightAt(x - e, z);
  const dz = terrainHeightAt(x, z + e) - terrainHeightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

export function isOnRunway(x, z, margin) {
  const m = margin || 0;
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + m &&
    Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + m;
}

function mixRgb(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

// Colour of one terrain facet: pasture, forest, farm patchwork, sand, rock
// and snow, chosen by height, slope and moisture noise.
export function terrainFacetColour(x, z, height, slope) {
  if (height < WATER_LEVEL + 0.4) {
    const sparkle = fractalNoise(x / 260, z / 260, 2);
    const deep = [24, 92, 138], shallow = [52, 150, 178];
    return mixRgb(deep, shallow, clamp01(sparkle * 0.9));
  }
  const moisture = fractalNoise(x / 900 + 11.2, z / 900 - 6.4, 3);
  let colour = mixRgb([96, 152, 62], [58, 122, 54], moisture);
  colour = mixRgb(colour, [140, 168, 74], smoothstep(90, 170, height) * 0.55);
  // Farm patchwork on the flat south-east plain and around the strip.
  const farmDist = Math.hypot(x - 1250, z - 1500);
  const nearStrip = Math.hypot(x, z - 900);
  if ((farmDist < 1450 || nearStrip < 1050) && slope < 0.16 && height > 12 && height < 60) {
    const cellX = Math.floor((x + 4000) / 300), cellZ = Math.floor((z + 4000) / 300);
    const pick = hashLattice(cellX * 3 + 17, cellZ * 5 - 9);
    const crops = [
      [122, 172, 66], [176, 190, 82], [96, 148, 58],
      [204, 178, 96], [84, 138, 66], [150, 176, 92],
    ];
    colour = mixRgb(colour, crops[Math.floor(pick * crops.length) % crops.length], 0.82);
  }
  // Dark pine forest belts.
  const forest = fractalNoise(x / 650 - 8.8, z / 650 + 3.3, 3);
  if (forest > 0.54 && height > 16 && height < 260) {
    colour = mixRgb(colour, [27, 82, 42], smoothstep(0.54, 0.76, forest) * 0.85);
  }
  // Sandy shore, then rock on steep or high ground, then snow caps.
  colour = mixRgb(colour, [222, 200, 148], smoothstep(9, 4.5, height));
  colour = mixRgb(colour, [116, 110, 104], smoothstep(0.42, 0.9, slope));
  colour = mixRgb(colour, [132, 124, 116], smoothstep(255, 385, height) * 0.85);
  colour = mixRgb(colour, [246, 249, 253], smoothstep(365, 485, height));
  return colour;
}

// --- Scenery placement (seeded, built once) --------------------------------

export const scenery = {
  trees: [], buildings: [], clouds: [], boats: [],
};

export function plantIslandScenery() {
  const rand = makeSeededRandom(20261219);
  // Pine trees in forest belts, clear of runway, town and water.
  let guard = 0;
  while (scenery.trees.length < 2000 && guard++ < 40000) {
    const x = (rand() - 0.5) * 10400;
    const z = (rand() - 0.5) * 10400;
    const h = terrainHeightAt(x, z);
    if (h < 9 || h > 205) continue;
    if (terrainSlopeAt(x, z) > 0.62) continue;
    if (isOnRunway(x, z, 150)) continue;
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.radius) continue;
    if (fractalNoise(x / 650 - 8.8, z / 650 + 3.3, 3) < 0.5 && rand() < 0.72) continue;
    scenery.trees.push({
      x, z, y: h, size: 15 + rand() * 12,
      hue: rand(), lean: (rand() - 0.5) * 0.08,
    });
  }
  // Harbour town: pastel houses on a loose street grid, a church spire,
  // and a lighthouse on the lake shore.
  const roofColours = [
    [176, 84, 64], [150, 70, 58], [96, 110, 128],
    [188, 128, 74], [120, 92, 110], [84, 120, 104],
  ];
  const wallColours = [
    [238, 228, 204], [232, 204, 176], [214, 224, 232],
    [240, 214, 190], [224, 232, 210], [236, 220, 220],
  ];
  for (let row = -4; row <= 4; row++) {
    for (let col = -4; col <= 4; col++) {
      if (rand() < 0.22) continue;
      const x = TOWN.x + col * 96 + (rand() - 0.5) * 34;
      const z = TOWN.z + row * 96 + (rand() - 0.5) * 34;
      const tall = rand() < 0.14;
      scenery.buildings.push({
        x, z, y: terrainHeightAt(x, z),
        w: 34 + rand() * 30, d: 34 + rand() * 30,
        h: tall ? 52 + rand() * 30 : 20 + rand() * 22,
        roof: roofColours[Math.floor(rand() * roofColours.length)],
        wall: wallColours[Math.floor(rand() * wallColours.length)],
        angle: (rand() - 0.5) * 0.22,
        windows: 2 + Math.floor(rand() * 3),
      });
    }
  }
  // Airfield hangars and the control tower beside the strip.
  scenery.buildings.push(
    { x: 150, z: 260, y: RUNWAY.elevation, w: 86, d: 60, h: 30, roof: [96, 128, 140], wall: [206, 214, 218], angle: 0, windows: 3, hangar: true },
    { x: 155, z: 130, y: RUNWAY.elevation, w: 72, d: 54, h: 26, roof: [150, 84, 64], wall: [228, 218, 200], angle: 0, windows: 2, hangar: true },
    { x: 128, z: -60, y: RUNWAY.elevation, w: 30, d: 30, h: 64, roof: [70, 92, 110], wall: [236, 232, 220], angle: 0, windows: 4, tower: true },
    { x: -140, z: 330, y: RUNWAY.elevation, w: 58, d: 44, h: 22, roof: [120, 140, 96], wall: [232, 224, 204], angle: 0.1, windows: 2, hangar: true },
  );
  // Cumulus clouds drifting over the island.
  for (let i = 0; i < 74; i++) {
    scenery.clouds.push({
      x: (rand() - 0.5) * 12000,
      z: (rand() - 0.5) * 12000,
      y: 580 + rand() * 460,
      scale: 105 + rand() * 200,
      puffs: 4 + Math.floor(rand() * 4),
      seed: rand() * 100,
    });
  }
  // Little sailing boats on the lake.
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2, r = rand() * LAKE.radius * 0.62;
    scenery.boats.push({
      x: LAKE.x + Math.cos(a) * r, z: LAKE.z + Math.sin(a) * r,
      heading: rand() * Math.PI * 2, sail: rand(),
    });
  }
}
