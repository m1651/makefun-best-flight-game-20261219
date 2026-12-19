// Glass-cockpit instruments: compass tape, airspeed and altitude tapes,
// artificial horizon and engine/airframe gauges. Drawn large and high
// contrast so altitude, speed and heading read at a glance, even shrunk.

export function drawGlassPanel(ctx, x, y, w, h, radius) {
  const r = radius || 12;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(8,20,34,0.68)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,250,0.42)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

export function drawCompassTape(ctx, cx, y, width, headingDeg) {
  const h = 48;
  drawGlassPanel(ctx, cx - width / 2, y, width, h, 10);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - width / 2 + 4, y + 3, width - 8, h - 6);
  ctx.clip();
  const pxPerDeg = width / 92;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let offset = -50; offset <= 50; offset += 5) {
    const deg = ((Math.round(headingDeg / 5) * 5 + offset) % 360 + 360) % 360;
    const x = cx + (offset - (headingDeg - Math.round(headingDeg / 5) * 5)) * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? 'rgba(235,248,255,0.95)' : 'rgba(170,214,240,0.55)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y + h - 8);
    ctx.lineTo(x, y + h - (major ? 20 : 14));
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || String(deg / 10).padStart(2, '0');
      ctx.font = '700 17px Arial, sans-serif';
      ctx.fillStyle = deg === 0 ? '#ffd166' : '#eaf6ff';
      ctx.fillText(label, x, y + 15);
    }
  }
  ctx.restore();
  // Heading bug and digital readout.
  ctx.beginPath();
  ctx.moveTo(cx - 9, y + h - 2);
  ctx.lineTo(cx + 9, y + h - 2);
  ctx.lineTo(cx, y + h - 13);
  ctx.closePath();
  ctx.fillStyle = '#ffd166';
  ctx.fill();
  ctx.font = '800 19px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0a1c2e';
  const label = `HDG ${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`;
  const textW = ctx.measureText(label).width + 18;
  ctx.fillStyle = 'rgba(255,209,102,0.95)';
  ctx.beginPath();
  ctx.roundRect(cx - textW / 2, y + h + 4, textW, 27, 7);
  ctx.fill();
  ctx.fillStyle = '#14263a';
  ctx.fillText(label, cx, y + h + 18);
}

function drawVerticalTape(ctx, x, y, w, h, value, step, label, unit, colour, format) {
  drawGlassPanel(ctx, x, y, w, h, 12);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3, y + 30, w - 6, h - 62);
  ctx.clip();
  const pxPerUnit = (h - 70) / (step * 6);
  const base = Math.round(value / step) * step;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = -4; i <= 4; i++) {
    const tickValue = base + i * step;
    if (tickValue < 0) continue;
    const ty = y + h / 2 - (tickValue - value) * pxPerUnit;
    ctx.strokeStyle = 'rgba(190,226,250,0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + w - 16, ty);
    ctx.lineTo(x + w - 5, ty);
    ctx.stroke();
    ctx.font = '700 15px Arial, sans-serif';
    ctx.fillStyle = 'rgba(226,244,255,0.92)';
    ctx.fillText(format(tickValue), x + w / 2 - 8, ty);
  }
  ctx.restore();
  ctx.font = '800 15px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fd8f8';
  ctx.fillText(label, x + w / 2, y + 17);
  // Digital window in the middle.
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x + 6, y + h / 2 - 19, w - 12, 38, 8);
  ctx.fill();
  ctx.fillStyle = '#0c1e30';
  ctx.font = '800 24px Arial, sans-serif';
  ctx.fillText(format(Math.max(0, Math.round(value))), x + w / 2, y + h / 2 - 2);
  ctx.font = '700 12px Arial, sans-serif';
  ctx.fillText(unit, x + w / 2, y + h / 2 + 13);
}

export function drawAirspeedTape(ctx, x, y, speedKnots, stallKnots) {
  drawVerticalTape(ctx, x, y, 96, 304, speedKnots, 20, 'AIRSPEED', 'KNOTS',
    speedKnots < stallKnots + 8 ? '#ff7a66' : '#8fe3ff', (v) => String(v));
}

export function drawAltitudeTape(ctx, x, y, altitudeFeet, verticalFeetPerMin) {
  drawVerticalTape(ctx, x, y, 104, 304, altitudeFeet, 200, 'ALTITUDE', 'FEET',
    '#a8f0c0', (v) => String(v));
  ctx.font = '800 16px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = verticalFeetPerMin < -700 ? '#ff9a7a' : '#c8ecff';
  const arrow = verticalFeetPerMin > 60 ? '▲' : verticalFeetPerMin < -60 ? '▼' : '■';
  ctx.fillText(`${arrow} ${Math.abs(Math.round(verticalFeetPerMin))} fpm`, x + 52, y + 330);
}

export function drawArtificialHorizon(ctx, x, y, size, pitchRad, rollRad) {
  const cx = x + size / 2, cy = y + size / 2, r = size / 2 - 4;
  drawGlassPanel(ctx, x, y, size, size, 14);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-rollRad);
  const pitchPx = pitchRad * size * 0.85;
  ctx.fillStyle = '#3d8fd1';
  ctx.fillRect(-size, -size + pitchPx, size * 2, size);
  ctx.fillStyle = '#8a6a42';
  ctx.fillRect(-size, pitchPx, size * 2, size);
  ctx.fillStyle = '#6f9e4e';
  ctx.fillRect(-size, pitchPx, size * 2, 5);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-size, pitchPx);
  ctx.lineTo(size, pitchPx);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const ly = pitchPx - (deg * Math.PI / 180) * size * 0.85;
    const half = deg % 20 === 0 ? size * 0.2 : size * 0.13;
    ctx.beginPath();
    ctx.moveTo(-half, ly);
    ctx.lineTo(half, ly);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bank pointer.
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.52, cy);
  ctx.lineTo(cx - r * 0.16, cy);
  ctx.lineTo(cx - r * 0.16, cy + r * 0.13);
  ctx.moveTo(cx + r * 0.52, cy);
  ctx.lineTo(cx + r * 0.16, cy);
  ctx.lineTo(cx + r * 0.16, cy + r * 0.13);
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-rollRad);
  ctx.beginPath();
  ctx.moveTo(0, -r + 3);
  ctx.lineTo(-7, -r + 15);
  ctx.lineTo(7, -r + 15);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  ctx.font = '800 12px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fd8f8';
  ctx.fillText('HORIZON', cx, y + size - 9);
}

export function drawGaugeBar(ctx, x, y, w, label, fraction, colour, valueText) {
  ctx.font = '800 13px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#bfe6fb';
  ctx.fillText(label, x, y + 8);
  const barX = x + 52, barW = w - 112;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.roundRect(barX, y, barW, 16, 5);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(barX, y, Math.max(4, barW * Math.min(1, Math.max(0, fraction))), 16, 5);
  ctx.fill();
  ctx.font = '800 14px Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'right';
  ctx.fillText(valueText, x + w, y + 8);
  ctx.textAlign = 'left';
}
