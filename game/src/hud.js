// Heads-up display: mission banner, objective marker, warnings and the
// full instrument suite arranged around the chase view without hiding the
// aeroplane. Altitude, speed and heading are always on screen.

import {
  drawGlassPanel, drawCompassTape, drawAirspeedTape, drawAltitudeTape,
  drawArtificialHorizon, drawGaugeBar,
} from './instruments.js';
import { drawMinimap } from './minimap.js';
import { headingDegrees, stallSpeedFor, KNOTS_PER_MS, FEET_PER_M } from './flight-model.js';
import { currentObjective, objectiveDistance, formatClock } from './missions.js';
import { terrainHeightAt } from './terrain.js';

export function drawFlightHud(ctx, width, height, plane, run, camera, timeSeconds) {
  const speedKnots = plane.speed * KNOTS_PER_MS;
  const altitudeFeet = plane.y * FEET_PER_M;
  const heading = headingDegrees(plane);

  drawMissionBanner(ctx, plane, run);
  drawCompassTape(ctx, width / 2, 14, 430, heading);
  drawObjectivePanel(ctx, width, plane, run);
  drawAirspeedTape(ctx, 16, height * 0.27, speedKnots, stallSpeedFor(plane) * KNOTS_PER_MS);
  drawAltitudeTape(ctx, width - 120, height * 0.27, altitudeFeet, plane.verticalSpeed * 196.85);
  drawArtificialHorizon(ctx, 16, height - 168, 152, plane.pitch, plane.roll);
  drawEngineGauges(ctx, width, height, plane);
  drawMinimap(ctx, width - 212, height - 212, 196, plane, run);
  drawCentreReticle(ctx, width, height, plane);
  drawObjectiveMarker(ctx, width, height, plane, run, camera);
  drawWarnings(ctx, width, plane, timeSeconds);
  if (run && timeSeconds < run.messageUntil && run.message) {
    drawToast(ctx, width, height, run.message);
  }
  // Height above ground, the number that matters on final — on a dark
  // pill so it stays readable over bright pasture and snow alike.
  const aglFeet = Math.max(0, (plane.y - terrainHeightAt(plane.x, plane.z)) * FEET_PER_M);
  ctx.fillStyle = 'rgba(8,22,36,0.66)';
  ctx.beginPath();
  ctx.roundRect(14, height - 196, 156, 24, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,250,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = '800 15px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = aglFeet < 220 && !plane.onGround ? '#ffb37a' : '#c8ecff';
  ctx.fillText(`AGL ${Math.round(aglFeet)} ft`, 22, height - 183);
  ctx.fillStyle = plane.gForce > 3 ? '#ffb37a' : '#c8ecff';
  ctx.fillText(`G ${plane.gForce.toFixed(1)}`, 118, height - 183);
}

function drawMissionBanner(ctx, plane, run) {
  drawGlassPanel(ctx, 16, 14, 318, 74, 12);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '800 15px Arial, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('✈ SKYLARK ISLE', 30, 34);
  ctx.font = '700 16px Arial, sans-serif';
  ctx.fillStyle = '#eaf6ff';
  ctx.fillText(run ? run.mission.name : 'Free Flight', 30, 56);
  ctx.font = '800 16px Arial, sans-serif';
  ctx.fillStyle = '#8fe3ff';
  const score = run ? run.score : 0;
  const clock = run ? formatClock(run.elapsed) : '0:00';
  const progress = run && run.objectives.length
    ? `  ·  ${Math.min(run.index + (run.finished ? 0 : 1), run.objectives.length)}/${run.objectives.length}`
    : '';
  ctx.fillText(`SCORE ${score}   ⏱ ${clock}${progress}`, 30, 78);
}

function drawObjectivePanel(ctx, width, plane, run) {
  const objective = run ? currentObjective(run) : null;
  drawGlassPanel(ctx, width - 334, 14, 318, 74, 12);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '800 13px Arial, sans-serif';
  ctx.fillStyle = '#9fd8f8';
  ctx.fillText('OBJECTIVE', width - 320, 32);
  ctx.font = '700 17px Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  const label = run && run.finished ? 'Sortie complete — well flown!'
    : objective ? objective.label
    : 'Explore the island · land to refuel';
  ctx.fillText(label, width - 320, 54, 292);
  ctx.font = '800 15px Arial, sans-serif';
  ctx.fillStyle = '#ffd166';
  let detail = '';
  if (objective) {
    const dist = objectiveDistance(plane, objective);
    detail = dist > 1000 ? `${(dist / 1000).toFixed(1)} km ahead` : `${Math.round(dist)} m ahead`;
    if (objective.kind === 'gate') detail += ` · stay below ${Math.round(objective.ceiling * FEET_PER_M)} ft`;
  }
  const windKnots = Math.round(Math.hypot(plane.windX, plane.windZ) * KNOTS_PER_MS);
  ctx.fillText(`${detail}${detail ? '   ' : ''}WIND ${windKnots} kt`, width - 320, 76);
}

function drawEngineGauges(ctx, width, height, plane) {
  const panelW = 540, panelH = 92;
  const x = width / 2 - panelW / 2, y = height - panelH - 14;
  drawGlassPanel(ctx, x, y, panelW, panelH, 12);
  const gaugeW = panelW - 168;
  drawGaugeBar(ctx, x + 16, y + 10, gaugeW, 'THR', plane.throttle,
    '#ffb347', `${Math.round(plane.throttle * 100)}%`);
  drawGaugeBar(ctx, x + 16, y + 36, gaugeW, 'FUEL', plane.fuel / 100,
    plane.fuel < 18 ? '#ff6a55' : '#7ad9a0', `${Math.round(plane.fuel)}%`);
  drawGaugeBar(ctx, x + 16, y + 62, gaugeW, 'HULL', plane.hull / 100,
    plane.hull < 35 ? '#ff6a55' : '#8fe3ff', `${Math.round(plane.hull)}%`);
  // Gear and flap tell-tales in their own column at the panel's right edge.
  ctx.strokeStyle = 'rgba(140,210,250,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x + panelW - 128, y + 10);
  ctx.lineTo(x + panelW - 128, y + panelH - 10);
  ctx.stroke();
  ctx.font = '800 14px Arial, sans-serif';
  ctx.textAlign = 'center';
  const gearText = plane.gearTravel > 0.95 ? 'GEAR ▼ DOWN' : plane.gearTravel < 0.05 ? 'GEAR ▲ UP' : 'GEAR …';
  ctx.fillStyle = plane.gearDown ? '#7ad9a0' : '#9fb6c6';
  ctx.fillText(gearText, x + panelW - 64, y + 18);
  ctx.fillStyle = plane.flaps > 0 ? '#ffd166' : '#9fb6c6';
  ctx.fillText(`FLAPS ${plane.flaps}`, x + panelW - 64, y + 44);
  ctx.fillStyle = plane.onGround ? '#ffd166' : '#9fb6c6';
  ctx.fillText(plane.onGround ? 'ON GROUND' : 'AIRBORNE', x + panelW - 64, y + 70);
}

function drawCentreReticle(ctx, width, height, plane) {
  const cx = width / 2, cy = height * 0.47;
  ctx.strokeStyle = 'rgba(190,240,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 20, cy);
  ctx.moveTo(cx + 20, cy); ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy - 20);
  ctx.stroke();
  // Flight-path marker drifts with pitch and sink.
  const fpmY = cy + (plane.pitch * -120) + plane.verticalSpeed * 1.6;
  const fpmX = cx - plane.roll * 46;
  ctx.strokeStyle = 'rgba(255,209,102,0.95)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(fpmX, fpmY, 8, 0, Math.PI * 2);
  ctx.moveTo(fpmX - 17, fpmY); ctx.lineTo(fpmX - 9, fpmY);
  ctx.moveTo(fpmX + 9, fpmY); ctx.lineTo(fpmX + 17, fpmY);
  ctx.moveTo(fpmX, fpmY - 14); ctx.lineTo(fpmX, fpmY - 9);
  ctx.stroke();
}

function drawObjectiveMarker(ctx, width, height, plane, run, camera) {
  const objective = run ? currentObjective(run) : null;
  if (!objective) return;
  const targetY = objective.kind === 'drop'
    ? terrainHeightAt(objective.x, objective.z) + 26
    : objective.y;
  const p = camera.project(objective.x, targetY, objective.z);
  const dist = objectiveDistance(plane, objective);
  let mx, my, offScreen = false, relativeBearing = 0;
  if (p && p.x > 70 && p.x < width - 70 && p.y > 110 && p.y < height - 130) {
    mx = p.x; my = p.y;
  } else {
    offScreen = true;
    const dx = objective.x - plane.x, dz = objective.z - plane.z;
    const bearing = Math.atan2(dx, -dz);
    let relative = bearing - plane.heading;
    while (relative > Math.PI) relative -= Math.PI * 2;
    while (relative < -Math.PI) relative += Math.PI * 2;
    relativeBearing = relative;
    mx = width / 2 + Math.sin(relative) * width * 0.36;
    my = height * 0.30 - Math.cos(relative) * 26;
    mx = Math.min(width - 90, Math.max(90, mx));
  }
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = 'rgba(255,196,64,0.95)';
  ctx.fillRect(-8, -8, 16, 16);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.strokeRect(-8, -8, 16, 16);
  ctx.restore();
  ctx.font = '800 15px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0';
  ctx.strokeStyle = 'rgba(8,20,34,0.8)';
  ctx.lineWidth = 3;
  const text = dist > 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  ctx.strokeText(text, mx, my + 30);
  ctx.fillText(text, mx, my + 30);
  if (offScreen) {
    // A chevron rotated toward the objective's relative bearing: point
    // the nose the way the chevron points and the marker comes to you.
    ctx.save();
    ctx.translate(mx, my - 30);
    ctx.rotate(relativeBearing);
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(8, 6);
    ctx.lineTo(0, 1.5);
    ctx.lineTo(-8, 6);
    ctx.closePath();
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,20,34,0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }
}

function drawWarnings(ctx, width, plane, timeSeconds) {
  const warnings = [];
  if (plane.stalled && !plane.onGround) warnings.push(['⚠ STALL — nose down, add power', '#ff6a55']);
  else if (!plane.onGround && plane.speed < stallSpeedFor(plane) + 4) {
    warnings.push(['⚠ LOW SPEED', '#ffb347']);
  }
  if (plane.fuel <= 0) warnings.push(['⚠ FUEL EMPTY — glide to the strip', '#ff6a55']);
  else if (plane.fuel < 15) warnings.push(['⚠ LOW FUEL — land to refuel', '#ffb347']);
  if (plane.hull < 35 && plane.hull > 0) warnings.push(['⚠ AIRFRAME DAMAGED — land gently', '#ffb347']);
  if (!plane.gearDown && !plane.onGround &&
      plane.y - terrainHeightAt(plane.x, plane.z) < 55 && plane.verticalSpeed < -1) {
    warnings.push(['⚠ GEAR UP', '#ff6a55']);
  }
  warnings.slice(0, 2).forEach(([text, colour], i) => {
    if (Math.floor(timeSeconds * 2.4) % 2 === 1 && i === 0) return;
    const y = 118 + i * 36;
    ctx.font = '800 21px Arial, sans-serif';
    const w = ctx.measureText(text).width + 36;
    ctx.fillStyle = 'rgba(60,12,8,0.72)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, y - 17, w, 34, 9);
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = colour;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, y + 1);
  });
}

function drawToast(ctx, width, height, message) {
  ctx.font = '700 21px Arial, sans-serif';
  const w = Math.min(width - 160, ctx.measureText(message).width + 44);
  const x = width / 2 - w / 2, y = height * 0.66;
  drawGlassPanel(ctx, x, y, w, 44, 11);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(message, width / 2, y + 23, w - 24);
}
