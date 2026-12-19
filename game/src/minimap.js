// Minimap: the whole island in one glance — coastline, lake, town, runway,
// every objective, and the Kestrel as a heading arrow. North is up.
// The island itself never changes, so it is painted once into an offscreen
// canvas at fine resolution and blitted each frame; only the objectives
// and the aeroplane are redrawn live.

import { terrainHeightAt, RUNWAY, LAKE, TOWN } from './terrain.js';
import { drawGlassPanel } from './instruments.js';

const MAP_RANGE = 5600; // metres from centre to map edge

function mapPoint(cx, cy, scale, x, z) {
  return { x: cx + x * scale, y: cy + z * scale };
}

// Height-banded island colours with a sandy shoreline ring, so the coast
// reads as a coast rather than a pixel staircase.
function islandColour(h) {
  if (h < 7) return '#e2d09a';
  if (h < 45) return '#7ab85e';
  if (h < 95) return '#5d9a4c';
  if (h < 165) return '#4c8a52';
  if (h < 240) return '#7d8a6a';
  if (h < 320) return '#9a9484';
  return '#eef3f6';
}

let cachedIsland = null;
let cachedSize = 0;

function paintIslandLayer(size) {
  const layer = document.createElement('canvas');
  const supersample = 2;
  layer.width = size * supersample;
  layer.height = size * supersample;
  const g = layer.getContext('2d');
  g.scale(supersample, supersample);
  const cx = size / 2, cy = size / 2;
  const scale = (size / 2 - 10) / MAP_RANGE;
  g.fillStyle = '#1d5f8a';
  g.fillRect(0, 0, size, size);
  // Faint range rings over the sea, 2 km apart.
  g.strokeStyle = 'rgba(190,225,250,0.16)';
  g.lineWidth = 1;
  for (const range of [2000, 4000]) {
    g.beginPath();
    g.arc(cx, cy, range * scale, 0, Math.PI * 2);
    g.stroke();
  }
  const cells = 110;
  const cellPx = size / cells;
  for (let iz = 0; iz < cells; iz++) {
    for (let ix = 0; ix < cells; ix++) {
      const wx = ((ix + 0.5) / cells * 2 - 1) * MAP_RANGE;
      const wz = ((iz + 0.5) / cells * 2 - 1) * MAP_RANGE;
      const h = terrainHeightAt(wx, wz);
      if (h < 3.4) continue;
      g.fillStyle = islandColour(h);
      g.fillRect(ix * cellPx, iz * cellPx, cellPx + 0.6, cellPx + 0.6);
    }
  }
  // Lake and town blobs.
  const lake = mapPoint(cx, cy, scale, LAKE.x, LAKE.z);
  g.beginPath();
  g.arc(lake.x, lake.y, LAKE.radius * scale * 0.74, 0, Math.PI * 2);
  g.fillStyle = '#2e86b8';
  g.fill();
  const town = mapPoint(cx, cy, scale, TOWN.x, TOWN.z);
  g.beginPath();
  g.arc(town.x, town.y, TOWN.radius * scale * 0.8, 0, Math.PI * 2);
  g.fillStyle = 'rgba(232,214,180,0.9)';
  g.fill();
  // Runway strip.
  const rwyTop = mapPoint(cx, cy, scale, RUNWAY.x, -RUNWAY.length / 2);
  const rwyBottom = mapPoint(cx, cy, scale, RUNWAY.x, RUNWAY.length / 2);
  g.strokeStyle = '#2c343c';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(rwyTop.x, rwyTop.y);
  g.lineTo(rwyBottom.x, rwyBottom.y);
  g.stroke();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.4;
  g.setLineDash([4, 4]);
  g.beginPath();
  g.moveTo(rwyTop.x, rwyTop.y);
  g.lineTo(rwyBottom.x, rwyBottom.y);
  g.stroke();
  g.setLineDash([]);
  return layer;
}

export function drawMinimap(ctx, x, y, size, plane, run) {
  drawGlassPanel(ctx, x, y, size, size, 14);
  const cx = x + size / 2, cy = y + size / 2;
  const scale = (size / 2 - 10) / MAP_RANGE;
  if (!cachedIsland || cachedSize !== size) {
    cachedIsland = paintIslandLayer(size);
    cachedSize = size;
  }
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, size - 8, size - 8, 11);
  ctx.clip();
  ctx.drawImage(cachedIsland, x, y, size, size);
  // Objectives, numbered in flying order; the active one pulses a halo.
  if (run) {
    run.objectives.forEach((objective, index) => {
      const p = mapPoint(cx, cy, scale, objective.x, objective.z);
      const active = index === run.index && !run.finished;
      if (active) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,196,64,0.30)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, active ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = objective.done ? '#5ce896' : active ? '#ffc440' : '#96dcff';
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,24,38,0.85)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      if (run.objectives.length > 1) {
        ctx.font = '800 8px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#10222f';
        ctx.fillText(String(index + 1), p.x, p.y + 0.5);
      }
    });
  }
  // The Kestrel, pointing along its heading, with a short track line
  // showing where the nose will take it over the next few seconds.
  const me = mapPoint(cx, cy, scale, plane.x, plane.z);
  if (!plane.onGround && plane.speed > 8) {
    ctx.strokeStyle = 'rgba(255,120,100,0.55)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(me.x, me.y);
    ctx.lineTo(
      me.x + Math.sin(plane.heading) * plane.speed * 14 * scale,
      me.y - Math.cos(plane.heading) * plane.speed * 14 * scale);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(me.x, me.y);
  ctx.rotate(plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(6.5, 7);
  ctx.lineTo(0, 3.6);
  ctx.lineTo(-6.5, 7);
  ctx.closePath();
  ctx.fillStyle = '#ff5548';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.font = '800 13px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#dff2ff';
  ctx.fillText('N', cx, y + 16);
  ctx.fillStyle = '#9fd8f8';
  ctx.font = '800 11px Arial, sans-serif';
  ctx.fillText('SKYLARK ISLE', cx, y + size - 10);
}
