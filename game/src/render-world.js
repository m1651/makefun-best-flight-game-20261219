// World rendering: a chase camera with a real 3D projection, the island
// heightfield drawn as shaded facets in three detail rings, and every
// object — runway, town, pines, rings, clouds, boats — painter-sorted into
// the same depth list so hills correctly hide what sits behind them.

import {
  terrainHeightAt, terrainFacetColour, scenery, RUNWAY, WATER_LEVEL, LAKE,
} from './terrain.js';
import { aircraftBasis } from './aircraft.js';
import { rgbCss, applyFogAndLight } from './render-sky.js';

function normalize(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}
function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
function angleLerp(a, b, t) {
  let diff = (b - a) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

// Smoothed camera rig: follows heading/pitch/roll with lag so the view
// never fights the pilot, and can snap for screenshot poses.
export function createCameraRig() {
  return {
    heading: 0, pitch: 0, roll: 0, mode: 'chase',
    snapTo(plane) {
      this.heading = plane.heading;
      this.pitch = plane.pitch;
      this.roll = plane.roll;
    },
    update(plane, dt) {
      const k = Math.min(1, dt * 3.4);
      this.heading = angleLerp(this.heading, plane.heading, k);
      this.pitch += (plane.pitch - this.pitch) * Math.min(1, dt * 2.6);
      this.roll += (plane.roll - this.roll) * Math.min(1, dt * 2.8);
    },
    build(width, height, plane, timeSeconds) {
      const focal = height * 0.98;
      let position, forward, rollAmount;
      if (this.mode === 'cockpit') {
        const basis = aircraftBasis(plane);
        position = {
          x: plane.x + basis.forward.x * 0.7 + basis.up.x * 1.25,
          y: plane.y + basis.forward.y * 0.7 + basis.up.y * 1.25,
          z: plane.z + basis.forward.z * 0.7 + basis.up.z * 1.25,
        };
        forward = basis.forward;
        rollAmount = plane.roll;
      } else {
        const rigBasis = aircraftBasis({
          heading: this.heading, pitch: this.pitch * 0.72, roll: 0,
        });
        const distance = 29;
        const lift = 8.6;
        position = {
          x: plane.x - rigBasis.forward.x * distance + rigBasis.up.x * lift,
          y: plane.y - rigBasis.forward.y * distance + rigBasis.up.y * lift,
          z: plane.z - rigBasis.forward.z * distance + rigBasis.up.z * lift,
        };
        const groundAtCamera = terrainHeightAt(position.x, position.z) + 4;
        if (position.y < groundAtCamera) position.y = groundAtCamera;
        const planeBasis = aircraftBasis(plane);
        const target = {
          x: plane.x + planeBasis.forward.x * 42,
          y: plane.y + planeBasis.forward.y * 42 + 2.5,
          z: plane.z + planeBasis.forward.z * 42,
        };
        forward = normalize({
          x: target.x - position.x, y: target.y - position.y, z: target.z - position.z,
        });
        rollAmount = this.roll * 0.52;
      }
      let right = normalize(cross(forward, { x: 0, y: 1, z: 0 }));
      if (!Number.isFinite(right.x)) right = { x: 1, y: 0, z: 0 };
      let up = cross(right, forward);
      const cr = Math.cos(rollAmount), sr = Math.sin(rollAmount);
      const rolledRight = {
        x: right.x * cr - up.x * sr, y: right.y * cr - up.y * sr, z: right.z * cr - up.z * sr,
      };
      const rolledUp = {
        x: right.x * sr + up.x * cr, y: right.y * sr + up.y * cr, z: right.z * sr + up.z * cr,
      };
      const shakeX = plane.shake > 0 ? Math.sin(timeSeconds * 47) * plane.shake * 5 : 0;
      const shakeY = plane.shake > 0 ? Math.cos(timeSeconds * 53) * plane.shake * 4 : 0;
      const camera = {
        width, height, focal,
        cx: width / 2 + shakeX, cy: height * 0.52 + shakeY,
        position, forward, right: rolledRight, up: rolledUp,
        project(x, y, z) {
          const dx = x - position.x, dy = y - position.y, dz = z - position.z;
          const camZ = dx * forward.x + dy * forward.y + dz * forward.z;
          if (camZ < 1.4) return null;
          const camX = dx * rolledRight.x + dy * rolledRight.y + dz * rolledRight.z;
          const camY = dx * rolledUp.x + dy * rolledUp.y + dz * rolledUp.z;
          const scale = focal / camZ;
          return { x: camera.cx + camX * scale, y: camera.cy - camY * scale, depth: camZ, scale };
        },
      };
      return camera;
    },
  };
}

// Clip a world polygon against the near plane, then project it.
function projectPolygon(camera, worldPts) {
  const camPts = worldPts.map((p) => {
    const dx = p.x - camera.position.x;
    const dy = p.y - camera.position.y;
    const dz = p.z - camera.position.z;
    return {
      x: dx * camera.right.x + dy * camera.right.y + dz * camera.right.z,
      y: dx * camera.up.x + dy * camera.up.y + dz * camera.up.z,
      z: dx * camera.forward.x + dy * camera.forward.y + dz * camera.forward.z,
    };
  });
  const near = 2.2;
  const clipped = [];
  for (let i = 0; i < camPts.length; i++) {
    const a = camPts[i], b = camPts[(i + 1) % camPts.length];
    if (a.z >= near) clipped.push(a);
    if ((a.z >= near) !== (b.z >= near)) {
      const t = (near - a.z) / (b.z - a.z);
      clipped.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: near });
    }
  }
  if (clipped.length < 3) return null;
  return clipped.map((p) => ({
    x: camera.cx + (p.x / p.z) * camera.focal,
    y: camera.cy - (p.y / p.z) * camera.focal,
    depth: p.z,
    scale: camera.focal / p.z,
  }));
}

function fillPolygon(ctx, screenPts, fillStyle) {
  ctx.beginPath();
  screenPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

const TERRAIN_RINGS = [
  { inner: 0, outer: 1020, step: 46 },
  { inner: 940, outer: 2620, step: 122 },
  { inner: 2480, outer: 6400, step: 305 },
];

function collectTerrainFacets(camera, palette, items) {
  const sun = palette.sunDirection;
  for (const ring of TERRAIN_RINGS) {
    const step = ring.step;
    const ix0 = Math.floor((camera.position.x - ring.outer) / step);
    const ix1 = Math.floor((camera.position.x + ring.outer) / step);
    const iz0 = Math.floor((camera.position.z - ring.outer) / step);
    const iz1 = Math.floor((camera.position.z + ring.outer) / step);
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const x0 = ix * step, z0 = iz * step;
        const cx = x0 + step / 2, cz = z0 + step / 2;
        const dx = cx - camera.position.x, dz = cz - camera.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > ring.outer || dist < ring.inner) continue;
        const camZ = dx * camera.forward.x + dz * camera.forward.z;
        if (camZ < -step * 1.6) continue;
        const h00 = terrainHeightAt(x0, z0);
        const h10 = terrainHeightAt(x0 + step, z0);
        const h11 = terrainHeightAt(x0 + step, z0 + step);
        const h01 = terrainHeightAt(x0, z0 + step);
        const avgH = (h00 + h10 + h11 + h01) / 4;
        const slope = Math.hypot(h10 - h00, h01 - h00) / step;
        const renderY = (h) => Math.max(h, WATER_LEVEL);
        const world = [
          { x: x0, y: renderY(h00), z: z0 },
          { x: x0 + step, y: renderY(h10), z: z0 },
          { x: x0 + step, y: renderY(h11), z: z0 + step },
          { x: x0, y: renderY(h01), z: z0 + step },
        ];
        const screen = projectPolygon(camera, world);
        if (!screen) continue;
        // Facet normal from height differences, lit by the sun.
        let nx = -(h10 - h00) / step, nz = -(h01 - h00) / step, ny = 1;
        if (avgH < WATER_LEVEL) { nx = 0; nz = 0; }
        const nLen = Math.hypot(nx, ny, nz);
        const diffuse = Math.max(0, (nx * sun.x + ny * sun.y + nz * sun.z) / nLen);
        const facetGrain = 0.93 + ((Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453) % 1 + 1) % 1 * 0.13;
        const shade = (0.52 + diffuse * 0.7) * palette.light * facetGrain;
        const colour = terrainFacetColour(cx, cz, avgH, slope);
        const depth = screen.reduce((s, p) => s + p.depth, 0) / screen.length;
        items.push({
          depth,
          screen,
          fill: rgbCss(applyFogAndLight(colour, dist, palette, shade)),
        });
      }
    }
  }
}

function flatQuad(x0, z0, x1, z1, y) {
  return [
    { x: x0, y, z: z0 }, { x: x1, y, z: z0 },
    { x: x1, y, z: z1 }, { x: x0, y, z: z1 },
  ];
}

function collectRunway(camera, palette, items, timeSeconds) {
  const y = RUNWAY.elevation + 0.55;
  const halfW = RUNWAY.width / 2, halfL = RUNWAY.length / 2;
  const push = (world, colour, bias) => {
    const screen = projectPolygon(camera, world);
    if (!screen) return;
    const depth = screen.reduce((s, p) => s + p.depth, 0) / screen.length - (bias || 0);
    const dist = Math.hypot(world[0].x - camera.position.x, world[0].z - camera.position.z);
    items.push({ depth, screen, fill: rgbCss(applyFogAndLight(colour, dist, palette, palette.light)) });
  };
  // Taxiway and apron first (under the strip markings).
  push(flatQuad(halfW, 90, 210, 150, y - 0.12), [96, 100, 104], 1);
  push(flatQuad(120, 40, 250, 340, y - 0.12), [104, 108, 112], 1);
  // Asphalt in segments so depth sorting hugs the terrain.
  const segments = 14;
  for (let i = 0; i < segments; i++) {
    const z0 = -halfL + (i / segments) * RUNWAY.length;
    const z1 = -halfL + ((i + 1) / segments) * RUNWAY.length;
    push(flatQuad(-halfW, z0, halfW, z1, y), i % 2 ? [62, 66, 72] : [68, 72, 78], 2);
  }
  // Edge lines, centreline dashes and threshold piano keys.
  push(flatQuad(-halfW + 1.2, -halfL, -halfW + 2.6, halfL, y + 0.06), [238, 240, 236], 4);
  push(flatQuad(halfW - 2.6, -halfL, halfW - 1.2, halfL, y + 0.06), [238, 240, 236], 4);
  for (let z = -halfL + 70; z < halfL - 60; z += 62) {
    push(flatQuad(-1.1, z, 1.1, z + 34, y + 0.07), [244, 246, 240], 5);
  }
  for (const endZ of [halfL - 58, -halfL + 14]) {
    for (let i = 0; i < 6; i++) {
      const x = -halfW + 4 + i * ((RUNWAY.width - 8) / 6);
      push(flatQuad(x, endZ, x + 4.4, endZ + 44, y + 0.07), [244, 246, 240], 5);
    }
  }
  // Touchdown zone bars.
  for (const z of [halfL - 170, halfL - 230]) {
    push(flatQuad(-13, z, -6, z + 30, y + 0.07), [244, 246, 240], 5);
    push(flatQuad(6, z, 13, z + 30, y + 0.07), [244, 246, 240], 5);
  }
  // Runway number painted at the south threshold.
  const numberAt = camera.project(0, y + 0.2, halfL - 118);
  if (numberAt && numberAt.depth < 2600) {
    items.push({
      depth: numberAt.depth - 6,
      draw(ctx) {
        ctx.save();
        ctx.translate(numberAt.x, numberAt.y);
        ctx.scale(1, 0.62);
        ctx.font = `700 ${Math.max(9, 17 * numberAt.scale)}px Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(244,246,240,0.92)';
        ctx.fillText('36', 0, 0);
        ctx.restore();
      },
    });
  }
  // Edge lights and approach light bars, glowing harder at dusk.
  const glowBoost = 0.55 + palette.dusk * 0.9;
  const lightDot = (x, ly, z, colour, size) => {
    const p = camera.project(x, ly, z);
    if (!p || p.depth > 4200) return;
    items.push({
      depth: p.depth - 7,
      draw(ctx) {
        const r = Math.max(1.6, size * p.scale);
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.6);
        glow.addColorStop(0, `rgba(${colour},${0.8 * glowBoost})`);
        glow.addColorStop(1, `rgba(${colour},0)`);
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(${colour},1)`;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2); ctx.fill();
      },
    });
  };
  for (let z = -halfL; z <= halfL; z += 95) {
    lightDot(-halfW - 3, y + 1.1, z, '255,226,150', 0.5);
    lightDot(halfW + 3, y + 1.1, z, '255,226,150', 0.5);
  }
  for (let i = 1; i <= 6; i++) {
    const z = halfL + i * 62;
    const flash = ((timeSeconds * 1.6 - i * 0.16) % 1 + 1) % 1 < 0.14;
    lightDot(0, RUNWAY.elevation + 1.6, z, flash ? '255,255,255' : '255,240,190', flash ? 0.85 : 0.55);
    lightDot(-16, RUNWAY.elevation + 1.4, z, '255,226,150', 0.42);
    lightDot(16, RUNWAY.elevation + 1.4, z, '255,226,150', 0.42);
  }
  // PAPI lights beside the touchdown zone.
  for (let i = 0; i < 4; i++) {
    lightDot(-halfW - 12 - i * 4.5, y + 1.2, halfL - 205, i < 2 ? '255,90,70' : '255,250,240', 0.55);
  }
}

function collectTrees(camera, palette, items) {
  for (const tree of scenery.trees) {
    const dx = tree.x - camera.position.x, dz = tree.z - camera.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 2150) continue;
    const base = camera.project(tree.x, tree.y, tree.z);
    if (!base) continue;
    const top = camera.project(tree.x + tree.lean * tree.size, tree.y + tree.size, tree.z);
    if (!top) continue;
    const green = [34 + tree.hue * 26, 96 + tree.hue * 34, 46 + tree.hue * 18];
    const fill = rgbCss(applyFogAndLight(green, dist, palette, palette.light));
    const darkFill = rgbCss(applyFogAndLight(
      [green[0] * 0.62, green[1] * 0.66, green[2] * 0.62], dist, palette, palette.light));
    const size = tree.size;
    items.push({
      depth: base.depth - 3,
      draw(ctx) {
        const heightPx = Math.max(2, base.y - top.y);
        const widthPx = Math.max(1.6, size * 0.34 * base.scale);
        ctx.fillStyle = darkFill;
        ctx.fillRect(base.x - widthPx * 0.07, base.y - heightPx * 0.16, widthPx * 0.14, heightPx * 0.16);
        for (let layer = 0; layer < 3; layer++) {
          const layerBaseY = base.y - heightPx * (0.1 + layer * 0.27);
          const layerTopY = base.y - heightPx * (0.46 + layer * 0.27);
          const layerW = widthPx * (1 - layer * 0.26);
          ctx.beginPath();
          ctx.moveTo(base.x - layerW / 2, layerBaseY);
          ctx.lineTo(base.x + layerW / 2, layerBaseY);
          ctx.lineTo(top.x, layerTopY);
          ctx.closePath();
          ctx.fillStyle = layer === 1 ? darkFill : fill;
          ctx.fill();
        }
      },
    });
  }
}

function collectBuildings(camera, palette, items, timeSeconds) {
  for (const b of scenery.buildings) {
    const dx = b.x - camera.position.x, dz = b.z - camera.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 3800) continue;
    const centre = camera.project(b.x, b.y + b.h / 2, b.z);
    if (!centre) continue;
    const cosA = Math.cos(b.angle), sinA = Math.sin(b.angle);
    const corner = (lx, ly, lz) => ({
      x: b.x + lx * cosA - lz * sinA,
      y: b.y + ly,
      z: b.z + lx * sinA + lz * cosA,
    });
    const hw = b.w / 2, hd = b.d / 2;
    const faces = [];
    const wallShade = [0.92, 0.72, 0.82, 0.62];
    const sides = [
      [corner(-hw, 0, hd), corner(hw, 0, hd), corner(hw, b.h, hd), corner(-hw, b.h, hd)],
      [corner(hw, 0, -hd), corner(-hw, 0, -hd), corner(-hw, b.h, -hd), corner(hw, b.h, -hd)],
      [corner(hw, 0, hd), corner(hw, 0, -hd), corner(hw, b.h, -hd), corner(hw, b.h, hd)],
      [corner(-hw, 0, -hd), corner(-hw, 0, hd), corner(-hw, b.h, hd), corner(-hw, b.h, -hd)],
    ];
    sides.forEach((world, i) => {
      const screen = projectPolygon(camera, world);
      if (!screen) return;
      const depth = screen.reduce((s, p) => s + p.depth, 0) / screen.length;
      faces.push({
        depth, screen, side: i,
        fill: rgbCss(applyFogAndLight(b.wall, dist, palette, wallShade[i] * palette.light)),
      });
    });
    // Pitched roof: two slabs meeting at a ridge.
    const ridgeH = b.h + Math.min(b.w, b.d) * 0.34;
    const roofFaces = [
      [corner(-hw - 2, b.h, hd + 2), corner(hw + 2, b.h, hd + 2), corner(hw + 2, ridgeH, 0), corner(-hw - 2, ridgeH, 0)],
      [corner(hw + 2, b.h, -hd - 2), corner(-hw - 2, b.h, -hd - 2), corner(-hw - 2, ridgeH, 0), corner(hw + 2, ridgeH, 0)],
    ];
    roofFaces.forEach((world, i) => {
      const screen = projectPolygon(camera, world);
      if (!screen) return;
      const depth = screen.reduce((s, p) => s + p.depth, 0) / screen.length;
      faces.push({
        depth, screen, side: -1,
        fill: rgbCss(applyFogAndLight(b.roof, dist, palette, (i ? 0.78 : 1.02) * palette.light)),
      });
    });
    faces.sort((a, b2) => b2.depth - a.depth);
    const litWindows = palette.dusk > 0.12;
    items.push({
      depth: centre.depth - 3,
      draw(ctx) {
        for (const face of faces) fillPolygon(ctx, face.screen, face.fill);
        // Windows on the nearest wall, lit warm at dusk.
        if (dist < 1900 && faces.length) {
          const wall = faces.filter((f) => f.side >= 0)
            .sort((a, b2) => a.depth - b2.depth)[0];
          if (wall && wall.screen.length === 4) {
            const [bl, br, tr, tl] = wall.screen;
            ctx.fillStyle = litWindows ? 'rgba(255,206,120,0.95)' : 'rgba(70,96,122,0.85)';
            const cols = b.windows, rows = Math.max(1, Math.floor(b.h / 17));
            for (let r = 0; r < rows; r++) {
              for (let c = 0; c < cols; c++) {
                const fx = (c + 0.5) / cols, fy = (r + 0.55) / (rows + 0.4);
                const x = (bl.x + (br.x - bl.x) * fx) * (1 - fy) + (tl.x + (tr.x - tl.x) * fx) * fy;
                const y = (bl.y + (br.y - bl.y) * fx) * (1 - fy) + (tl.y + (tr.y - tl.y) * fx) * fy;
                const s = Math.max(1.4, 2.6 * centre.scale);
                ctx.fillRect(x - s / 2, y - s * 0.7, s, s * 1.4);
              }
            }
          }
        }
        if (b.tower) {
          const cab = camera.project(b.x, b.y + b.h + 9, b.z);
          if (cab) {
            const w = Math.max(4, 17 * cab.scale), h = Math.max(3, 9 * cab.scale);
            ctx.fillStyle = 'rgba(46,84,112,0.96)';
            ctx.fillRect(cab.x - w / 2, cab.y - h / 2, w, h);
            ctx.fillStyle = 'rgba(190,228,248,0.85)';
            ctx.fillRect(cab.x - w / 2, cab.y - h / 2, w, h * 0.42);
            const blink = (timeSeconds % 1.6) < 0.8;
            ctx.fillStyle = blink ? 'rgba(90,255,170,1)' : 'rgba(255,255,255,0.95)';
            ctx.beginPath();
            ctx.arc(cab.x, cab.y - h * 0.85, Math.max(2, 1.1 * cab.scale), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (b.hangar && dist < 1600) {
          const door = camera.project(b.x, b.y + b.h * 0.42, b.z + b.d / 2 + 0.4);
          if (door) {
            const w = Math.max(4, b.w * 0.62 * door.scale);
            const h = Math.max(3, b.h * 0.8 * door.scale);
            ctx.fillStyle = 'rgba(58,70,80,0.92)';
            ctx.fillRect(door.x - w / 2, door.y - h / 2, w, h);
            ctx.strokeStyle = 'rgba(220,230,238,0.5)';
            ctx.lineWidth = 1;
            for (let i = 1; i < 5; i++) {
              ctx.beginPath();
              ctx.moveTo(door.x - w / 2 + (w / 5) * i, door.y - h / 2);
              ctx.lineTo(door.x - w / 2 + (w / 5) * i, door.y + h / 2);
              ctx.stroke();
            }
          }
        }
      },
    });
  }
}

function collectCloudsAndBoats(camera, palette, items, timeSeconds) {
  for (const cloud of scenery.clouds) {
    const driftX = ((cloud.x + timeSeconds * 7 + 7000) % 14000) - 7000;
    const p = camera.project(driftX, cloud.y, cloud.z);
    if (!p || p.depth > 9500) continue;
    const dist = Math.hypot(driftX - camera.position.x, cloud.z - camera.position.z);
    const duskTint = palette.dusk;
    const base = applyFogAndLight(
      [252, 250 - duskTint * 42, 255 - duskTint * 78], dist * 0.55, palette,
      Math.max(palette.light, 0.92));
    const shade = applyFogAndLight(
      [202, 212 - duskTint * 36, 228 - duskTint * 62], dist * 0.55, palette,
      Math.max(palette.light, 0.85));
    items.push({
      depth: p.depth,
      draw(ctx) {
        const w = cloud.scale * p.scale;
        if (w < 6) return;
        for (let i = 0; i < cloud.puffs; i++) {
          const t = i / Math.max(1, cloud.puffs - 1);
          const px = p.x + (t - 0.5) * w * 1.05;
          const py = p.y + Math.sin(cloud.seed + i * 2.1) * w * 0.06
            - Math.sin(t * Math.PI) * w * 0.1;
          const r = w * (0.2 + 0.15 * Math.sin(t * Math.PI)
            + 0.05 * Math.sin(cloud.seed * 3 + i * 1.3) ** 2);
          ctx.beginPath();
          ctx.ellipse(px, py + r * 0.34, r * 1.12, r * 0.58, 0, 0, Math.PI * 2);
          ctx.fillStyle = rgbCss(shade, 0.66);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(px, py, r * 1.14, r * 0.78, 0, 0, Math.PI * 2);
          ctx.fillStyle = rgbCss(base, 0.92);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(px - r * 0.24, py - r * 0.34, r * 0.58, r * 0.42, 0, 0, Math.PI * 2);
          ctx.fillStyle = rgbCss(base, 0.95);
          ctx.fill();
        }
      },
    });
  }
  for (const boat of scenery.boats) {
    const bob = Math.sin(timeSeconds * 1.3 + boat.x) * 0.5;
    const hull = camera.project(boat.x, WATER_LEVEL + 1 + bob, boat.z);
    if (!hull || hull.depth > 3600) continue;
    const mastTop = camera.project(boat.x, WATER_LEVEL + 17 + bob, boat.z);
    if (!mastTop) continue;
    items.push({
      depth: hull.depth - 2,
      draw(ctx) {
        const w = Math.max(3, 13 * hull.scale);
        ctx.fillStyle = 'rgba(120,72,48,0.95)';
        ctx.beginPath();
        ctx.moveTo(hull.x - w / 2, hull.y);
        ctx.lineTo(hull.x + w / 2, hull.y);
        ctx.lineTo(hull.x + w * 0.32, hull.y + w * 0.16);
        ctx.lineTo(hull.x - w * 0.32, hull.y + w * 0.16);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(hull.x, hull.y - 1);
        ctx.lineTo(mastTop.x, mastTop.y);
        ctx.lineTo(hull.x + w * 0.42, hull.y - 1);
        ctx.closePath();
        ctx.fillStyle = boat.sail > 0.5 ? 'rgba(250,248,240,0.96)' : 'rgba(248,214,150,0.96)';
        ctx.fill();
      },
    });
  }
  // A skein of birds circling the lake shore.
  const flockAngle = timeSeconds * 0.045;
  const flockX = LAKE.x + 620 + Math.cos(flockAngle) * 420;
  const flockZ = LAKE.z + 520 + Math.sin(flockAngle) * 420;
  for (let i = 0; i < 9; i++) {
    const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
    const bx = flockX + side * row * 16 - row * 7;
    const bz = flockZ + row * 13;
    const by = 215 + Math.sin(timeSeconds * 1.8 + i) * 5 + row * 2;
    const p = camera.project(bx, by, bz);
    if (!p || p.depth > 3200) continue;
    const flap = Math.sin(timeSeconds * 9 + i * 1.4) * 0.55;
    items.push({
      depth: p.depth - 2,
      draw(ctx) {
        const w = Math.max(2.5, 5.2 * p.scale);
        ctx.strokeStyle = 'rgba(38,48,58,0.88)';
        ctx.lineWidth = Math.max(1.2, 0.32 * p.scale);
        ctx.beginPath();
        ctx.moveTo(p.x - w, p.y + flap * w * 0.5);
        ctx.quadraticCurveTo(p.x - w * 0.4, p.y - w * 0.18, p.x, p.y);
        ctx.quadraticCurveTo(p.x + w * 0.4, p.y - w * 0.18, p.x + w, p.y + flap * w * 0.5);
        ctx.stroke();
      },
    });
  }
}

function collectObjectives(camera, palette, items, run, timeSeconds) {
  if (!run) return;
  run.objectives.forEach((objective, index) => {
    const isActive = index === run.index && !run.finished;
    // Only the active objective and the next one draw in the world, so the
    // sky stays clean; the minimap still shows the whole course.
    if (!objective.done && index > run.index + 1) return;
    if (objective.kind === 'ring' || objective.kind === 'gate') {
      const centre = camera.project(objective.x, objective.y, objective.z);
      if (!centre || centre.depth > 6500) return;
      if (!isActive && !objective.done && centre.depth < 190) return;
      const facing = objective.facing || 0;
      const rightX = Math.cos(facing), rightZ = Math.sin(facing);
      const points = [];
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const p = camera.project(
          objective.x + rightX * Math.cos(a) * objective.radius,
          objective.y + Math.sin(a) * objective.radius,
          objective.z + rightZ * Math.cos(a) * objective.radius,
        );
        if (!p) return;
        points.push(p);
      }
      const colour = objective.done ? '92,232,150' : isActive ? '255,196,64' : '150,220,255';
      items.push({
        depth: centre.depth - 4,
        draw(ctx) {
          ctx.beginPath();
          points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.closePath();
          ctx.fillStyle = `rgba(${colour},${isActive ? 0.10 : 0.045})`;
          ctx.fill();
          ctx.save();
          if (isActive) {
            ctx.shadowColor = `rgba(${colour},0.95)`;
            ctx.shadowBlur = 22;
          }
          ctx.strokeStyle = `rgba(${colour},${objective.done ? 0.55 : 0.98})`;
          ctx.lineWidth = Math.max(2.2, 1.5 * centre.scale);
          ctx.stroke();
          ctx.restore();
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = Math.max(1, 0.45 * centre.scale);
          ctx.stroke();
          if (isActive) {
            // Rotating chevrons point the way through.
            for (let c = 0; c < 4; c++) {
              const a = timeSeconds * 1.5 + (c / 4) * Math.PI * 2;
              const px = centre.x + Math.cos(a) * objective.radius * centre.scale * 0.82;
              const py = centre.y + Math.sin(a) * objective.radius * centre.scale * 0.82;
              const s = Math.max(3, 2.4 * centre.scale);
              ctx.fillStyle = 'rgba(255,224,130,0.95)';
              ctx.beginPath();
              ctx.moveTo(px, py - s);
              ctx.lineTo(px + s * 0.8, py + s * 0.7);
              ctx.lineTo(px - s * 0.8, py + s * 0.7);
              ctx.closePath();
              ctx.fill();
            }
          }
        },
      });
      if (isActive) {
        // Light pillar so the next ring reads from across the island.
        const groundY = Math.max(terrainHeightAt(objective.x, objective.z), WATER_LEVEL);
        const top = camera.project(objective.x, objective.y + objective.radius, objective.z);
        const bottom = camera.project(objective.x, groundY, objective.z);
        if (top && bottom) {
          items.push({
            depth: centre.depth - 2,
            draw(ctx) {
              const w = Math.max(2, 3.2 * centre.scale);
              const grad = ctx.createLinearGradient(0, top.y, 0, bottom.y);
              grad.addColorStop(0, 'rgba(255,210,90,0.30)');
              grad.addColorStop(1, 'rgba(255,210,90,0.02)');
              ctx.fillStyle = grad;
              ctx.fillRect(centre.x - w / 2, top.y, w, bottom.y - top.y);
            },
          });
        }
      }
    } else if (objective.kind === 'drop') {
      const groundY = terrainHeightAt(objective.x, objective.z);
      const centre = camera.project(objective.x, groundY + 1, objective.z);
      if (!centre || centre.depth > 6500) return;
      const colour = objective.done ? '92,232,150' : isActive ? '255,120,80' : '255,190,120';
      items.push({
        depth: centre.depth - 4,
        draw(ctx) {
          for (const [radius, alpha] of [[objective.radius, 0.16], [objective.radius * 0.62, 0.2], [objective.radius * 0.3, 0.3]]) {
            ctx.beginPath();
            for (let i = 0; i <= 36; i++) {
              const a = (i / 36) * Math.PI * 2;
              const px = objective.x + Math.cos(a) * radius;
              const pz = objective.z + Math.sin(a) * radius;
              const p = camera.project(px, terrainHeightAt(px, pz) + 1.2, pz);
              if (!p) continue;
              if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
            }
            ctx.closePath();
            ctx.fillStyle = `rgba(${colour},${alpha})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(${colour},0.95)`;
            ctx.lineWidth = Math.max(1.6, 0.8 * centre.scale);
            ctx.stroke();
          }
          // Smoke flare rising from the clearing.
          for (let i = 0; i < 6; i++) {
            const rise = ((timeSeconds * 9 + i * 13) % 78);
            const p = camera.project(
              objective.x + Math.sin(timeSeconds + i) * 3,
              groundY + 4 + rise, objective.z);
            if (!p) continue;
            const r = Math.max(2, (3 + rise * 0.16) * p.scale);
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255,120,70,${0.34 * (1 - rise / 78)})`;
            ctx.fill();
          }
        },
      });
    } else if (objective.kind === 'checkpoint') {
      const centre = camera.project(objective.x, objective.y, objective.z);
      if (!centre || centre.depth > 8000) return;
      const colour = objective.done ? '92,232,150' : isActive ? '255,196,64' : '150,220,255';
      const groundY = Math.max(terrainHeightAt(objective.x, objective.z), WATER_LEVEL);
      const top = camera.project(objective.x, objective.y + 150, objective.z);
      const bottom = camera.project(objective.x, groundY, objective.z);
      items.push({
        depth: centre.depth - 4,
        draw(ctx) {
          if (top && bottom) {
            const w = Math.max(2, 5 * centre.scale);
            const grad = ctx.createLinearGradient(0, top.y, 0, bottom.y);
            grad.addColorStop(0, `rgba(${colour},0.02)`);
            grad.addColorStop(0.5, `rgba(${colour},${isActive ? 0.30 : 0.13})`);
            grad.addColorStop(1, `rgba(${colour},0.02)`);
            ctx.fillStyle = grad;
            ctx.fillRect(centre.x - w / 2, top.y, w, bottom.y - top.y);
          }
          const s = Math.max(5, 9 * centre.scale) * (1 + Math.sin(timeSeconds * 3.2) * 0.12);
          ctx.save();
          ctx.translate(centre.x, centre.y);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = `rgba(${colour},0.92)`;
          ctx.fillRect(-s / 2, -s / 2, s, s);
          ctx.strokeStyle = 'rgba(255,255,255,0.9)';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(-s / 2, -s / 2, s, s);
          ctx.restore();
        },
      });
    } else if (objective.kind === 'land' && isActive) {
      // Glidepath hoops on final approach.
      for (let i = 0; i < 4; i++) {
        const z = RUNWAY.length / 2 + 190 + i * 230;
        const y = RUNWAY.elevation + 34 + i * 30;
        const centre = camera.project(0, y, z);
        if (!centre || centre.depth > 4200 || centre.depth < 280) continue;
        items.push({
          depth: centre.depth - 3,
          draw(ctx) {
            const r = Math.max(4, 13.5 * centre.scale);
            ctx.beginPath();
            ctx.ellipse(centre.x, centre.y, r, r * 0.92, 0, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(120,240,190,0.75)';
            ctx.lineWidth = Math.max(1.6, 0.7 * centre.scale);
            ctx.setLineDash([7, 6]);
            ctx.stroke();
            ctx.setLineDash([]);
          },
        });
      }
    }
  });
}

function collectCratesAndParticles(camera, items, extras) {
  for (const crate of extras.crates) {
    const p = camera.project(crate.x, crate.y, crate.z);
    if (!p || p.depth > 4000) continue;
    items.push({
      depth: p.depth - 5,
      draw(ctx) {
        const s = Math.max(3, 3.4 * p.scale);
        if (!crate.landed) {
          const canopyY = p.y - s * 3.1;
          ctx.beginPath();
          ctx.arc(p.x, canopyY, s * 1.9, Math.PI, 0);
          ctx.closePath();
          ctx.fillStyle = 'rgba(248,150,70,0.95)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(90,60,40,0.8)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p.x - s * 1.9, canopyY);
          ctx.lineTo(p.x - s * 0.5, p.y - s * 0.5);
          ctx.moveTo(p.x + s * 1.9, canopyY);
          ctx.lineTo(p.x + s * 0.5, p.y - s * 0.5);
          ctx.stroke();
        }
        ctx.fillStyle = '#9a6b3d';
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.strokeStyle = 'rgba(70,44,22,0.9)';
        ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.beginPath();
        ctx.moveTo(p.x - s / 2, p.y - s / 2);
        ctx.lineTo(p.x + s / 2, p.y + s / 2);
        ctx.moveTo(p.x + s / 2, p.y - s / 2);
        ctx.lineTo(p.x - s / 2, p.y + s / 2);
        ctx.stroke();
      },
    });
  }
  for (const particle of extras.particles) {
    const p = camera.project(particle.x, particle.y, particle.z);
    if (!p || p.depth > 3000) continue;
    items.push({
      depth: p.depth - 5,
      draw(ctx) {
        const r = Math.max(1.2, particle.size * p.scale);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${particle.colour},${Math.max(0, particle.life) * 0.75})`;
        ctx.fill();
      },
    });
  }
}

// Draw the whole island: terrain facets plus every object, far to near.
export function drawIslandWorld(ctx, camera, palette, run, extras, timeSeconds) {
  const items = [];
  collectTerrainFacets(camera, palette, items);
  collectRunway(camera, palette, items, timeSeconds);
  collectTrees(camera, palette, items);
  collectBuildings(camera, palette, items, timeSeconds);
  collectCloudsAndBoats(camera, palette, items, timeSeconds);
  collectObjectives(camera, palette, items, run, timeSeconds);
  collectCratesAndParticles(camera, items, extras);
  items.sort((a, b) => b.depth - a.depth);
  for (const item of items) {
    if (item.draw) item.draw(ctx);
    else {
      fillPolygon(ctx, item.screen, item.fill);
      ctx.strokeStyle = item.fill;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}
