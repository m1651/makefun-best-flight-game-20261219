// The Kestrel: a polygon-built propeller aeroplane drawn through the same
// 3D projection as the island — tapered fuselage, glazed canopy, red wing
// tips, deflecting ailerons/elevator/rudder, spinning propeller disc,
// navigation lights, landing gear and a soft shadow on the terrain below.

import { terrainHeightAt } from './terrain.js';
import { rgbCss, applyFogAndLight } from './render-sky.js';

export function aircraftBasis(plane) {
  const ch = Math.cos(plane.heading), sh = Math.sin(plane.heading);
  const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
  const cr = Math.cos(plane.roll), sr = Math.sin(plane.roll);
  const right0 = { x: ch, y: 0, z: sh };
  const forward = { x: sh * cp, y: sp, z: -ch * cp };
  const up0 = { x: -sh * sp, y: cp, z: ch * sp };
  const right = {
    x: right0.x * cr - up0.x * sr,
    y: right0.y * cr - up0.y * sr,
    z: right0.z * cr - up0.z * sr,
  };
  const up = {
    x: right0.x * sr + up0.x * cr,
    y: right0.y * sr + up0.y * cr,
    z: right0.z * sr + up0.z * cr,
  };
  return { right, up, forward };
}

function localToWorld(plane, basis, r, u, f) {
  return {
    x: plane.x + basis.right.x * r + basis.up.x * u + basis.forward.x * f,
    y: plane.y + basis.right.y * r + basis.up.y * u + basis.forward.y * f,
    z: plane.z + basis.right.z * r + basis.up.z * u + basis.forward.z * f,
  };
}

const CREAM = [244, 236, 214];
const RED = [196, 52, 48];
const DARK_RED = [150, 38, 40];
const CANOPY = [34, 62, 92];
const TYRE = [30, 32, 36];
const METAL = [150, 158, 166];

// Build the face list in local coordinates (r = right, u = up, f = forward).
function buildKestrelFaces(plane) {
  const faces = [];
  const quad = (a, b, c, d, colour) => faces.push({ pts: [a, b, c, d], colour });
  const tri = (a, b, c, colour) => faces.push({ pts: [a, b, c], colour });

  // Fuselage: tapered rings from tail to nose, cream above, red belly,
  // with a cheatline stripe where the two meet.
  const rings = [
    { f: -4.9, rx: 0.16, ry: 0.34, cy: 0.42 },
    { f: -3.6, rx: 0.42, ry: 0.58, cy: 0.3 },
    { f: -1.8, rx: 0.68, ry: 0.82, cy: 0.18 },
    { f: 0.2, rx: 0.82, ry: 0.95, cy: 0.12 },
    { f: 1.9, rx: 0.8, ry: 0.9, cy: 0.1 },
    { f: 3.3, rx: 0.68, ry: 0.78, cy: 0.08 },
    { f: 4.25, rx: 0.5, ry: 0.58, cy: 0.08 },
  ];
  const SIDES = 10;
  const ringPoint = (ring, i) => {
    const a = (i / SIDES) * Math.PI * 2;
    return [Math.cos(a) * ring.rx, ring.cy + Math.sin(a) * ring.ry, ring.f];
  };
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < SIDES; i++) {
      const a0 = (i / SIDES) * Math.PI * 2;
      const sinMid = Math.sin(a0 + Math.PI / SIDES);
      const colour = sinMid < -0.28 ? RED : sinMid < 0.08 ? DARK_RED : CREAM;
      quad(ringPoint(rings[r], i), ringPoint(rings[r], i + 1),
        ringPoint(rings[r + 1], i + 1), ringPoint(rings[r + 1], i), colour);
    }
  }
  // Engine cowling face and spinner cone.
  const nose = rings[rings.length - 1];
  for (let i = 0; i < SIDES; i++) {
    tri(ringPoint(nose, i), ringPoint(nose, i + 1), [0, 0.08, 4.95], i % 2 ? RED : DARK_RED);
  }

  // Glazed canopy: a faceted bubble with a bright sky reflection band.
  const canopyRings = [
    { f: -1.25, rx: 0.34, top: 1.0 },
    { f: -0.35, rx: 0.62, top: 1.42 },
    { f: 0.75, rx: 0.64, top: 1.44 },
    { f: 1.75, rx: 0.42, top: 1.08 },
  ];
  for (let r = 0; r < canopyRings.length - 1; r++) {
    const a = canopyRings[r], b = canopyRings[r + 1];
    const seg = (ring, t) => [ring.rx * Math.cos(t), 0.62 + (ring.top - 0.62) * Math.sin(t), ring.f];
    for (let i = 0; i < 5; i++) {
      const t0 = (i / 5) * Math.PI, t1 = ((i + 1) / 5) * Math.PI;
      const glass = i === 2 ? [96, 150, 196] : i === 1 || i === 3 ? [52, 92, 128] : CANOPY;
      quad(seg(a, t0), seg(a, t1), seg(b, t1), seg(b, t0), glass);
    }
  }

  // Main wing: tapered box, red tips, deflecting ailerons at the trailing edge.
  const wingY = -0.18, halfSpan = 6.1;
  const aileronLift = plane.aileron * 0.34;
  for (const side of [-1, 1]) {
    const rootX = side * 0.55, tipX = side * halfSpan;
    const tipColour = RED;
    // Upper surface in two panels so the tip can be red.
    quad([rootX, wingY + 0.09, 1.55], [side * 4.4, wingY + 0.09, 1.28],
      [side * 4.4, wingY + 0.09, -0.42], [rootX, wingY + 0.09, -0.55], CREAM);
    quad([side * 4.4, wingY + 0.09, 1.28], [tipX, wingY + 0.07, 1.02],
      [tipX, wingY + 0.07, -0.2], [side * 4.4, wingY + 0.09, -0.42], tipColour);
    // Lower surface and leading edge.
    quad([rootX, wingY - 0.09, -0.55], [side * 4.4, wingY - 0.09, -0.42],
      [side * 4.4, wingY - 0.09, 1.28], [rootX, wingY - 0.09, 1.55], DARK_RED);
    quad([side * 4.4, wingY - 0.09, -0.42], [tipX, wingY - 0.07, -0.2],
      [tipX, wingY - 0.07, 1.02], [side * 4.4, wingY - 0.09, 1.28], DARK_RED);
    quad([rootX, wingY - 0.09, 1.55], [tipX, wingY - 0.07, 1.02],
      [tipX, wingY + 0.07, 1.02], [rootX, wingY + 0.09, 1.55], RED);
    // Aileron hinged behind the outer trailing edge.
    const hingeY = wingY + (side > 0 ? -aileronLift : aileronLift);
    quad([side * 3.1, wingY + 0.05, -0.46], [side * 5.7, wingY + 0.04, -0.26],
      [side * 5.7, hingeY, -0.95], [side * 3.1, hingeY, -1.12], RED);
    // Island roundel painted on the upper wing.
    const roundelCentre = [side * 3.35, wingY + 0.115, 0.42];
    for (let i = 0; i < 10; i++) {
      const a0 = (i / 10) * Math.PI * 2, a1 = ((i + 1) / 10) * Math.PI * 2;
      tri(roundelCentre,
        [roundelCentre[0] + Math.cos(a0) * 0.72, roundelCentre[1], roundelCentre[2] + Math.sin(a0) * 0.72],
        [roundelCentre[0] + Math.cos(a1) * 0.72, roundelCentre[1], roundelCentre[2] + Math.sin(a1) * 0.72],
        i % 2 ? [52, 116, 178] : [240, 244, 248]);
    }
    tri([roundelCentre[0], roundelCentre[1] + 0.012, roundelCentre[2] - 0.3],
      [roundelCentre[0] + 0.3, roundelCentre[1] + 0.012, roundelCentre[2] + 0.24],
      [roundelCentre[0] - 0.3, roundelCentre[1] + 0.012, roundelCentre[2] + 0.24], RED);
    // Wing strut down to the fuselage.
    quad([side * 0.6, -0.72, 0.9], [side * 0.72, -0.72, 0.62],
      [side * 2.6, wingY - 0.05, 0.7], [side * 2.6, wingY - 0.05, 0.98], METAL);
  }

  // Tailplane with elevator, and the fin with a deflecting rudder.
  const elevatorLift = plane.elevator * 0.3;
  for (const side of [-1, 1]) {
    quad([side * 0.12, 0.52, -3.95], [side * 2.25, 0.52, -4.25],
      [side * 2.25, 0.52, -4.85], [side * 0.12, 0.52, -4.8], side > 0 ? CREAM : CREAM);
    quad([side * 0.12, 0.5, -4.8], [side * 2.25, 0.5, -4.85],
      [side * 2.25, 0.5 - elevatorLift, -5.45], [side * 0.12, 0.5 - elevatorLift, -5.4], RED);
  }
  const rudderSwing = plane.rudder * 0.42;
  quad([-0.07, 0.55, -3.7], [-0.07, 2.05, -4.55], [-0.07, 2.05, -5.0], [-0.07, 0.55, -4.85], RED);
  quad([0.07, 0.55, -4.85], [0.07, 2.05, -5.0], [0.07, 2.05, -4.55], [0.07, 0.55, -3.7], DARK_RED);
  quad([0, 2.02, -5.0], [rudderSwing, 1.95, -5.72], [rudderSwing, 0.62, -5.72], [0, 0.58, -4.88], CREAM);

  // Exhaust stub under the cowling and a pitot tube under the left wing.
  quad([-0.42, -0.62, 3.6], [-0.28, -0.62, 3.6],
    [-0.3, -0.88, 3.05], [-0.46, -0.88, 3.05], [74, 66, 62]);
  quad([-3.4, wingY - 0.1, 1.15], [-3.3, wingY - 0.1, 1.15],
    [-3.3, wingY - 0.42, 1.5], [-3.4, wingY - 0.42, 1.5], METAL);

  // Landing gear: legs, wheel spats and tyres, tucked away when retracted.
  // Sized generously so a gear-down final reads clearly from the chase view.
  if (plane.gearTravel > 0.04) {
    const drop = plane.gearTravel;
    for (const side of [-1, 1]) {
      const wx = side * 1.42, wy = -0.55 - drop * 1.12;
      quad([side * 0.78, -0.6, 1.14], [side * 1.04, -0.6, 0.74],
        [wx + side * 0.1, wy + 0.5, 0.74], [wx - side * 0.12, wy + 0.5, 1.14], METAL);
      // Spat and tyre as a flattened box.
      quad([wx - 0.24, wy + 0.58, 1.46], [wx + 0.24, wy + 0.58, 1.46],
        [wx + 0.24, wy - 0.34, 0.42], [wx - 0.24, wy - 0.34, 0.42], RED);
      quad([wx - 0.28, wy - 0.3, 1.3], [wx + 0.28, wy - 0.3, 1.3],
        [wx + 0.28, wy - 0.78, 0.58], [wx - 0.28, wy - 0.78, 0.58], TYRE);
    }
    quad([-0.06, -0.1, -4.6], [0.06, -0.1, -4.6],
      [0.06, -0.1 - drop * 0.75, -4.85], [-0.06, -0.1 - drop * 0.75, -4.85], TYRE);
  }
  return faces;
}

function faceShade(worldPts, palette) {
  const [a, b, c] = worldPts;
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;
  const s = palette.sunDirection;
  const diffuse = Math.abs(nx * s.x + ny * s.y + nz * s.z);
  // A generous ambient floor keeps the Kestrel readable at sunset instead
  // of collapsing into a black silhouette against the town lights.
  return (0.64 + diffuse * 0.52) * palette.light;
}

// Draw the aeroplane through the camera projection, painter-sorted by face.
export function drawAircraft(ctx, camera, plane, palette, timeSeconds) {
  const basis = aircraftBasis(plane);
  const faces = buildKestrelFaces(plane);
  const projected = [];
  for (const face of faces) {
    const world = face.pts.map(([r, u, f]) => localToWorld(plane, basis, r, u, f));
    const screen = world.map((p) => camera.project(p.x, p.y, p.z));
    if (screen.some((p) => !p)) continue;
    const depth = screen.reduce((sum, p) => sum + p.depth, 0) / screen.length;
    projected.push({ screen, depth, colour: face.colour, shade: faceShade(world, palette) });
  }
  projected.sort((a, b) => b.depth - a.depth);
  for (const face of projected) {
    ctx.beginPath();
    face.screen.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = rgbCss(applyFogAndLight(face.colour, face.depth, palette, face.shade));
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,30,28,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Propeller: translucent disc plus two blurred blades.
  const hub = localToWorld(plane, basis, 0, 0.08, 4.98);
  const hubScreen = camera.project(hub.x, hub.y, hub.z);
  if (hubScreen) {
    const radius = 1.85 * hubScreen.scale;
    ctx.beginPath();
    ctx.arc(hubScreen.x, hubScreen.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220,228,236,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,246,250,0.34)';
    ctx.lineWidth = Math.max(1.5, radius * 0.035);
    ctx.stroke();
    // Blades with motion-blur ghosts either side, so the disc reads as a
    // spinning propeller rather than a frozen dark cross over the canopy.
    for (const ghost of [-0.62, -0.3, 0.3, 0.62]) {
      for (let blade = 0; blade < 2; blade++) {
        const a = plane.propAngle + ghost + blade * Math.PI;
        const tip = localToWorld(plane, basis, Math.cos(a) * 1.8, 0.08 + Math.sin(a) * 1.8, 4.98);
        const tipScreen = camera.project(tip.x, tip.y, tip.z);
        if (!tipScreen) continue;
        ctx.beginPath();
        ctx.moveTo(hubScreen.x, hubScreen.y);
        ctx.lineTo(tipScreen.x, tipScreen.y);
        ctx.strokeStyle = 'rgba(38,34,36,0.13)';
        ctx.lineWidth = Math.max(2, radius * 0.075);
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
    for (let blade = 0; blade < 2; blade++) {
      const a = plane.propAngle + blade * Math.PI;
      const tip = localToWorld(plane, basis, Math.cos(a) * 1.8, 0.08 + Math.sin(a) * 1.8, 4.98);
      const tipScreen = camera.project(tip.x, tip.y, tip.z);
      if (!tipScreen) continue;
      ctx.beginPath();
      ctx.moveTo(hubScreen.x, hubScreen.y);
      ctx.lineTo(tipScreen.x, tipScreen.y);
      ctx.strokeStyle = 'rgba(38,34,36,0.48)';
      ctx.lineWidth = Math.max(2, radius * 0.07);
      ctx.lineCap = 'round';
      ctx.stroke();
      // Pale blade tip, as painted on the real thing.
      const tipMark = localToWorld(plane, basis, Math.cos(a) * 1.58, 0.08 + Math.sin(a) * 1.58, 4.98);
      const markScreen = camera.project(tipMark.x, tipMark.y, tipMark.z);
      if (markScreen) {
        ctx.beginPath();
        ctx.moveTo(markScreen.x, markScreen.y);
        ctx.lineTo(tipScreen.x, tipScreen.y);
        ctx.strokeStyle = 'rgba(244,236,214,0.65)';
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.arc(hubScreen.x, hubScreen.y, Math.max(2.5, radius * 0.1), 0, Math.PI * 2);
    ctx.fillStyle = '#8c2f2f';
    ctx.fill();
  }

  // Aerial wire from the canopy mast back to the fin.
  const mast = localToWorld(plane, basis, 0, 1.62, -0.9);
  const finTop = localToWorld(plane, basis, 0, 2.02, -4.7);
  const mastScreen = camera.project(mast.x, mast.y, mast.z);
  const finScreen = camera.project(finTop.x, finTop.y, finTop.z);
  if (mastScreen && finScreen) {
    ctx.beginPath();
    ctx.moveTo(mastScreen.x, mastScreen.y);
    ctx.lineTo(finScreen.x, finScreen.y);
    ctx.strokeStyle = 'rgba(30,34,40,0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Navigation lights: red port, green starboard, white tail, strobing.
  const strobe = (timeSeconds % 1.1) < 0.07;
  const lights = [
    { at: [-6.12, -0.1, 0.45], colour: '255,70,60', glow: 0.85 },
    { at: [6.12, -0.1, 0.45], colour: '70,255,140', glow: 0.85 },
    { at: [0, 0.5, -5.5], colour: '255,255,255', glow: strobe ? 1.6 : 0.4 },
    { at: [0, 2.08, -4.8], colour: '255,60,50', glow: 0.55 + 0.45 * Math.sin(timeSeconds * 4.4) },
  ];
  for (const light of lights) {
    const world = localToWorld(plane, basis, light.at[0], light.at[1], light.at[2]);
    const p = camera.project(world.x, world.y, world.z);
    if (!p) continue;
    const r = Math.max(2.2, 0.16 * p.scale) * (0.7 + light.glow * 0.5);
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
    glow.addColorStop(0, `rgba(${light.colour},${0.75 * light.glow})`);
    glow.addColorStop(1, `rgba(${light.colour},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(${light.colour},1)`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Soft aircraft shadow projected onto the terrain (or water) below.
export function drawAircraftShadow(ctx, camera, plane) {
  const groundY = Math.max(terrainHeightAt(plane.x, plane.z), 3.4);
  const altitude = plane.y - groundY;
  if (altitude > 420 || altitude < 0) return;
  const alpha = 0.34 * Math.max(0, 1 - altitude / 420);
  const spread = 1 + altitude / 260;
  const sinH = Math.sin(plane.heading), cosH = Math.cos(plane.heading);
  const sunShift = altitude * 0.16;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const along = Math.cos(a) * 5.4 * spread;
    const across = Math.sin(a) * 6.4 * spread;
    const x = plane.x + sinH * along + cosH * across - sunShift * 0.6;
    const z = plane.z - cosH * along + sinH * across + sunShift * 0.35;
    const p = camera.project(x, groundY + 0.5, z);
    if (!p) { started = false; continue; }
    if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = `rgba(12,26,18,${alpha})`;
  ctx.fill();
}

// Cockpit view furniture: engine cowling, canopy frame and glareshield.
export function drawCockpitFrame(ctx, width, height, plane, palette) {
  const horizonY = height * 0.62;
  ctx.beginPath();
  ctx.moveTo(width * 0.30, height);
  ctx.quadraticCurveTo(width * 0.38, horizonY, width * 0.5, horizonY - 6);
  ctx.quadraticCurveTo(width * 0.62, horizonY, width * 0.70, height);
  ctx.closePath();
  const cowl = ctx.createLinearGradient(0, horizonY, 0, height);
  cowl.addColorStop(0, rgbCss(applyFogAndLight(RED, 4, palette, 0.95)));
  cowl.addColorStop(1, rgbCss(applyFogAndLight(DARK_RED, 4, palette, 0.6)));
  ctx.fillStyle = cowl;
  ctx.fill();
  // Propeller arc over the cowling.
  ctx.beginPath();
  ctx.arc(width / 2, horizonY + height * 0.1, height * 0.34,
    Math.PI * 1.08, Math.PI * 1.92);
  ctx.strokeStyle = 'rgba(235,242,248,0.30)';
  ctx.lineWidth = 7;
  ctx.stroke();
  // Glareshield and canopy pillars.
  ctx.fillStyle = 'rgba(16,22,30,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height * 0.86);
  ctx.quadraticCurveTo(width / 2, height * 0.76, width, height * 0.86);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,28,38,0.9)';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(width * 0.015, height * 0.9);
  ctx.quadraticCurveTo(width * 0.1, height * 0.3, width * 0.34, -10);
  ctx.moveTo(width * 0.985, height * 0.9);
  ctx.quadraticCurveTo(width * 0.9, height * 0.3, width * 0.66, -10);
  ctx.stroke();
  if (plane.stalled) {
    ctx.fillStyle = 'rgba(255,70,50,0.10)';
    ctx.fillRect(0, 0, width, height);
  }
}
