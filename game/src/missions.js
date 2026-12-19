// The island job board: six sorties with different goals — ring slalom,
// cargo drops, a low canyon run, a judged landing, a timed checkpoint race
// and a sunset delivery on one tank — plus free flight over Skylark Isle.

function ringAt(x, y, z, radius, label) {
  return { kind: 'ring', x, y, z, radius: radius || 36, label, done: false };
}
function gateAt(x, y, z, label) {
  return { kind: 'gate', x, y, z, radius: 42, label, done: false, ceiling: 185 };
}
function dropAt(x, z, label) {
  return { kind: 'drop', x, y: 0, z, radius: 95, label, done: false };
}
function checkpointAt(x, y, z, label) {
  return { kind: 'checkpoint', x, y, z, radius: 150, label, done: false };
}
function landingObjective(label) {
  return { kind: 'land', x: 0, y: 24, z: 0, radius: 0, label, done: false };
}

// Face each ring along the course so the pilot threads it, not clips it.
function orientRings(objectives) {
  let prev = null;
  for (const objective of objectives) {
    if (objective.kind === 'ring' || objective.kind === 'gate') {
      const next = objectives[objectives.indexOf(objective) + 1];
      const from = prev || objective;
      const to = next || objective;
      objective.facing = Math.atan2(to.x - from.x, -(to.z - from.z));
    }
    prev = objective;
  }
  return objectives;
}

export const MISSIONS = [
  {
    id: 'slalom', name: 'Sortie 1 · Ring Slalom', timeOfDay: 0.22,
    brief: 'Thread all eight rings over lake, town and ridge.',
    parTime: 150, goldScore: 2600,
    start: { x: -40, y: 200, z: 1030, heading: 0.03, speed: 54, throttle: 0.74, gearDown: false },
    buildObjectives: () => orientRings([
      ringAt(0, 185, 620, 38, 'Ring 1 · over the strip'),
      ringAt(-210, 225, -300, 36, 'Ring 2 · west pasture'),
      ringAt(-1220, 245, -1080, 38, 'Ring 3 · across the lake'),
      ringAt(-330, 315, -1780, 36, 'Ring 4 · north ridge'),
      ringAt(700, 335, -1520, 36, 'Ring 5 · peak shoulder'),
      ringAt(1330, 265, -430, 36, 'Ring 6 · harbour town'),
      ringAt(760, 215, 680, 36, 'Ring 7 · farm plain'),
      ringAt(0, 190, 1180, 40, 'Ring 8 · home straight'),
    ]),
  },
  {
    id: 'cargo', name: 'Sortie 2 · Cargo Drop', timeOfDay: 0.38,
    brief: 'Drop three supply crates (Space) onto the marked clearings.',
    parTime: 240, goldScore: 2400,
    start: { x: 350, y: 275, z: 1650, heading: -0.25, speed: 52, throttle: 0.72, gearDown: false },
    buildObjectives: () => [
      dropAt(1280, 1420, 'Crate 1 · farm clearing'),
      dropAt(-640, -260, 'Crate 2 · lake-shore meadow'),
      dropAt(1620, -820, 'Crate 3 · east headland'),
    ],
  },
  {
    id: 'canyon', name: 'Sortie 3 · Canyon Run', timeOfDay: 0.5,
    brief: 'Six low gates down the river valley. Stay under the ceiling.',
    parTime: 130, goldScore: 2400,
    start: { x: -1180, y: 150, z: 2920, heading: -0.06, speed: 58, throttle: 0.8, gearDown: false },
    buildObjectives: () => orientRings([
      gateAt(-1310, 105, 2280, 'Gate 1 · valley mouth'),
      gateAt(-1580, 100, 1620, 'Gate 2 · pine narrows'),
      gateAt(-1620, 105, 940, 'Gate 3 · river bend'),
      gateAt(-1370, 110, 300, 'Gate 4 · sheep meadow'),
      gateAt(-1240, 115, -260, 'Gate 5 · lake approach'),
      gateAt(-1420, 130, -760, 'Gate 6 · over the water'),
    ]),
  },
  {
    id: 'landing', name: 'Sortie 4 · Precision Landing', timeOfDay: 0.62,
    brief: 'One judged arrival: gentle sink, on the centreline, in the zone.',
    parTime: 120, goldScore: 1500,
    start: { x: 60, y: 250, z: 2150, heading: -0.03, speed: 46, throttle: 0.42, gearDown: true, flaps: 1 },
    buildObjectives: () => [landingObjective('Land on runway 36')],
  },
  {
    id: 'race', name: 'Sortie 5 · Checkpoint Race', timeOfDay: 0.45,
    brief: 'A timed lap of the island. Every second is points.',
    parTime: 210, goldScore: 3000,
    start: { x: 0, y: 230, z: 1250, heading: 0, speed: 62, throttle: 0.9, gearDown: false },
    buildObjectives: () => [
      checkpointAt(0, 225, -950, 'Checkpoint 1 · north strip'),
      checkpointAt(1650, 365, -1650, 'Checkpoint 2 · high peak'),
      checkpointAt(2650, 270, 550, 'Checkpoint 3 · east coast'),
      checkpointAt(1250, 225, 2150, 'Checkpoint 4 · south farms'),
      checkpointAt(-650, 210, 2450, 'Checkpoint 5 · south shore'),
      checkpointAt(-2150, 265, 850, 'Checkpoint 6 · west hills'),
      checkpointAt(-2350, 305, -1350, 'Checkpoint 7 · far peak'),
      checkpointAt(-650, 245, -2150, 'Checkpoint 8 · north ridge'),
      checkpointAt(0, 200, 250, 'Finish · over the strip'),
    ],
  },
  {
    id: 'sunset', name: 'Sortie 6 · Sunset Delivery', timeOfDay: 0.94,
    brief: 'Two rings, one crate, then land before dark — on one tank.',
    parTime: 240, goldScore: 2800,
    start: { x: -950, y: 295, z: 1900, heading: 0.55, speed: 54, throttle: 0.74, gearDown: false, fuel: 58 },
    buildObjectives: () => orientRings([
      ringAt(-260, 265, 1050, 38, 'Ring 1 · evening climb'),
      ringAt(620, 300, 250, 38, 'Ring 2 · town lights'),
      dropAt(1180, -520, 'Crate · headland farm'),
      landingObjective('Land before dark'),
    ]),
  },
];

export const FREE_FLIGHT = {
  id: 'free', name: 'Free Flight', timeOfDay: 0.3,
  brief: 'The whole island is yours. Land to refuel.',
  parTime: 0, goldScore: 0,
  start: { x: 0, y: 26, z: 380, heading: 0, speed: 0, throttle: 0, gearDown: true },
  buildObjectives: () => [],
};

export function createMissionRun(mission) {
  return {
    mission,
    objectives: mission.buildObjectives(),
    index: 0,
    score: 0,
    elapsed: 0,
    combo: 0,
    cratesDropped: 0,
    finished: false,
    message: mission.brief,
    messageUntil: 6,
  };
}

export function currentObjective(run) {
  return run.objectives[run.index] || null;
}

export function medalForScore(run) {
  const gold = run.mission.goldScore;
  if (!gold) return '—';
  if (run.score >= gold) return 'GOLD';
  if (run.score >= gold * 0.72) return 'SILVER';
  if (run.score >= gold * 0.45) return 'BRONZE';
  return 'COMPLETE';
}

export function objectiveDistance(plane, objective) {
  if (!objective) return 0;
  return Math.hypot(plane.x - objective.x, plane.y - objective.y, plane.z - objective.z);
}

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
