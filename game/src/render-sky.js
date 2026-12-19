// Sky, sun and daylight palette. One time-of-day value (0 = dawn, 1 = dusk)
// drives the gradient, sun position, fog colour and facet lighting, so the
// morning slalom and the sunset delivery feel like different sorties.

const DAY_KEYS = [
  { t: 0.0, top: [58, 96, 158], horizon: [250, 196, 140], fog: [238, 205, 168], sun: [255, 190, 110], light: 0.72 },
  { t: 0.25, top: [52, 122, 205], horizon: [186, 224, 246], fog: [198, 226, 242], sun: [255, 244, 200], light: 1.0 },
  { t: 0.55, top: [44, 116, 202], horizon: [176, 220, 244], fog: [192, 222, 240], sun: [255, 250, 224], light: 1.05 },
  { t: 0.8, top: [64, 96, 172], horizon: [248, 196, 138], fog: [236, 204, 170], sun: [255, 196, 116], light: 0.88 },
  { t: 1.0, top: [42, 52, 112], horizon: [252, 138, 92], fog: [232, 162, 128], sun: [255, 138, 72], light: 0.66 },
];

function mix(a, b, t) { return a + (b - a) * t; }
function mixRgb(a, b, t) { return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }

export function paletteForTimeOfDay(timeOfDay) {
  const t = Math.min(1, Math.max(0, timeOfDay));
  let lo = DAY_KEYS[0], hi = DAY_KEYS[DAY_KEYS.length - 1];
  for (let i = 0; i < DAY_KEYS.length - 1; i++) {
    if (t >= DAY_KEYS[i].t && t <= DAY_KEYS[i + 1].t) { lo = DAY_KEYS[i]; hi = DAY_KEYS[i + 1]; break; }
  }
  const f = hi.t === lo.t ? 0 : (t - lo.t) / (hi.t - lo.t);
  // Sun sweeps east to west; elevation peaks near midday.
  const azimuth = (55 + t * 245) * Math.PI / 180;
  const elevation = (8 + Math.sin(Math.min(1, Math.max(0.04, t)) * Math.PI) * 46) * Math.PI / 180;
  const sunDirection = {
    x: Math.sin(azimuth) * Math.cos(elevation),
    y: Math.sin(elevation),
    z: -Math.cos(azimuth) * Math.cos(elevation),
  };
  return {
    top: mixRgb(lo.top, hi.top, f),
    horizon: mixRgb(lo.horizon, hi.horizon, f),
    fog: mixRgb(lo.fog, hi.fog, f),
    sun: mixRgb(lo.sun, hi.sun, f),
    light: mix(lo.light, hi.light, f),
    sunDirection,
    dusk: Math.max(0, (t - 0.78) / 0.22),
  };
}

export function rgbCss(colour, alpha) {
  const r = Math.round(Math.min(255, Math.max(0, colour[0])));
  const g = Math.round(Math.min(255, Math.max(0, colour[1])));
  const b = Math.round(Math.min(255, Math.max(0, colour[2])));
  return alpha === undefined ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

export function applyFogAndLight(colour, distance, palette, shade) {
  const fogAmount = 1 - Math.exp(-distance / 5200);
  const lit = shade === undefined ? 1 : shade;
  return [
    (colour[0] * lit) + (palette.fog[0] - colour[0] * lit) * fogAmount,
    (colour[1] * lit) + (palette.fog[1] - colour[1] * lit) * fogAmount,
    (colour[2] * lit) + (palette.fog[2] - colour[2] * lit) * fogAmount,
  ];
}

// Paint the sky gradient, sun disc with glow, and early stars at dusk.
// The horizon line follows the camera pitch and roll so the world tilts
// around the pilot in a banked turn.
export function drawSkyAndSun(ctx, camera, palette, timeSeconds) {
  const { width, height } = camera;
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, rgbCss(palette.top));
  gradient.addColorStop(0.52, rgbCss(mixRgb(palette.top, palette.horizon, 0.62)));
  gradient.addColorStop(0.78, rgbCss(palette.horizon));
  gradient.addColorStop(1, rgbCss(mixRgb(palette.horizon, palette.fog, 0.55)));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // Project the sun direction through the camera basis.
  const s = palette.sunDirection;
  const camX = s.x * camera.right.x + s.y * camera.right.y + s.z * camera.right.z;
  const camY = s.x * camera.up.x + s.y * camera.up.y + s.z * camera.up.z;
  const camZ = s.x * camera.forward.x + s.y * camera.forward.y + s.z * camera.forward.z;
  if (camZ > 0.08) {
    const sx = camera.cx + (camX / camZ) * camera.focal;
    const sy = camera.cy - (camY / camZ) * camera.focal;
    if (sx > -260 && sx < width + 260 && sy > -260 && sy < height + 260) {
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 250);
      glow.addColorStop(0, rgbCss(palette.sun, 0.95));
      glow.addColorStop(0.12, rgbCss(palette.sun, 0.55));
      glow.addColorStop(0.45, rgbCss(palette.sun, 0.16));
      glow.addColorStop(1, rgbCss(palette.sun, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 250, sy - 250, 500, 500);
      ctx.beginPath();
      ctx.arc(sx, sy, 30 + palette.dusk * 12, 0, Math.PI * 2);
      ctx.fillStyle = rgbCss([255, 252, 238], 0.96);
      ctx.fill();
    }
  }

  if (palette.dusk > 0.25) {
    ctx.fillStyle = `rgba(255,255,255,${(palette.dusk - 0.25) * 0.75})`;
    for (let i = 0; i < 70; i++) {
      const x = ((i * 173.3 + 41) % width);
      const y = ((i * 97.7 + 13) % (height * 0.42));
      const twinkle = 0.6 + 0.4 * Math.sin(timeSeconds * 2 + i * 1.7);
      ctx.globalAlpha = twinkle * palette.dusk;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
}
