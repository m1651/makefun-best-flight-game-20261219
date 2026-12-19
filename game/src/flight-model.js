// Flight model for the Kestrel: throttle, lift and stall, coordinated turns,
// flap and gear drag, wind gusts, ground roll, landing judgement and damage.
// Arcade-honest rather than a simulator — every control answers at every
// speed, but energy discipline (throttle, bank, pitch) decides the sortie.

import { terrainHeightAt, terrainSlopeAt, isOnRunway, RUNWAY } from './terrain.js';

export const KNOTS_PER_MS = 1.94384;
export const FEET_PER_M = 3.28084;

export function createAircraftState() {
  return {
    x: 0, y: RUNWAY.elevation + 2, z: 380,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, verticalSpeed: 0,
    throttle: 0, fuel: 100, hull: 100,
    gearDown: true, gearTravel: 1, flaps: 0,
    onGround: true, stalled: false, gForce: 1,
    elevator: 0, aileron: 0, rudder: 0, propAngle: 0,
    windX: 3.4, windZ: 1.6, gustPhase: 0,
    touchdown: null, crashed: false, crashReason: '',
    shake: 0, airTime: 0,
  };
}

export function placeAircraft(plane, spot) {
  Object.assign(plane, createAircraftState(), spot);
  plane.gearTravel = plane.gearDown ? 1 : 0;
  if (spot.onGround === undefined) plane.onGround = plane.speed < 20;
  return plane;
}

export function headingDegrees(plane) {
  const deg = (plane.heading * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function stallSpeedFor(plane) {
  return 27 - plane.flaps * 3.2 + Math.max(0, Math.abs(plane.roll) - 0.5) * 7;
}

export function forwardVector(plane) {
  const cp = Math.cos(plane.pitch);
  return {
    x: Math.sin(plane.heading) * cp,
    y: Math.sin(plane.pitch),
    z: -Math.cos(plane.heading) * cp,
  };
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// One physics step. `controls` carries -1..1 pitch/roll/rudder demands plus
// throttle delta and brake; `events` collects touchdown/crash/refuel notes
// for the mission layer and the sound engine.
export function stepFlightModel(plane, controls, dt, events) {
  if (plane.crashed) return;
  const groundHere = terrainHeightAt(plane.x, plane.z);
  const heightAboveGround = plane.y - groundHere;

  // --- Controls answer in proportion to airflow ---------------------------
  const authority = clamp(plane.speed / 34, 0.12, 1);
  plane.elevator += (controls.pitch - plane.elevator) * Math.min(1, dt * 9);
  plane.aileron += (controls.roll - plane.aileron) * Math.min(1, dt * 9);
  plane.rudder += (controls.rudder - plane.rudder) * Math.min(1, dt * 7);
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt, 0, 1);
  if (plane.fuel <= 0) plane.throttle = 0;
  plane.gearTravel = clamp(plane.gearTravel + (plane.gearDown ? dt : -dt) / 1.6, 0, 1);

  // --- Wind: a steady sea breeze with slow gusts --------------------------
  plane.gustPhase += dt;
  const gust = Math.sin(plane.gustPhase * 0.45) * 0.5 + Math.sin(plane.gustPhase * 1.7) * 0.22;
  plane.windX = 3.2 + gust * 2.6;
  plane.windZ = 1.4 + Math.cos(plane.gustPhase * 0.6) * 1.8;

  if (!plane.onGround) {
    // Roll toward the demand, self-levelling when the stick is centred.
    // Ailerons bite less at low speed, so the roll-in feels lazier on
    // final approach than it does at cruise.
    const rollTarget = controls.roll * 1.12;
    const rollRate = (controls.roll !== 0 ? 2.5 : 1.5) * (0.3 + 0.7 * authority);
    plane.roll += clamp(rollTarget - plane.roll, -rollRate * dt, rollRate * dt);
    // Pitch demand sets a target attitude the nose flies to and holds, so
    // a steady stick means a steady climb or descent, never a loop. The
    // wing stalls past the critical speed and drops the nose itself.
    const pitchTarget = controls.pitch > 0 ? controls.pitch * 0.46 : controls.pitch * 0.54;
    const pitchRate = 0.25 + authority * 0.85;
    plane.pitch = clamp(
      plane.pitch + clamp(pitchTarget - plane.pitch, -pitchRate * dt, pitchRate * dt),
      -0.72, 0.62);
    const stallSpeed = stallSpeedFor(plane);
    // Stall with hysteresis: the wing lets go below the stall speed but
    // only reattaches once the Kestrel has genuinely regained flying
    // speed, so hovering right at the boundary cannot flicker the state.
    plane.stalled = plane.stalled
      ? plane.speed < stallSpeed + 3.5
      : plane.speed < stallSpeed;
    if (plane.stalled) {
      plane.pitch -= dt * 0.55;
      plane.roll += Math.sin(plane.gustPhase * 13) * dt * 0.24;
      plane.shake = Math.min(1, plane.shake + dt * 3);
    } else if (plane.speed < stallSpeed + 4) {
      // Pre-stall buffet: a warning tremor through the airframe before
      // the wing actually lets go.
      const buffet = 1 - (plane.speed - stallSpeed) / 4;
      plane.shake = Math.max(plane.shake - dt * 2.4, buffet * 0.45);
    } else {
      plane.shake = Math.max(0, plane.shake - dt * 2.4);
    }
    // Coordinated turn from bank, plus a whisper of rudder.
    const turnRate = (Math.tan(clamp(plane.roll, -1.2, 1.2)) * 9.81) /
      Math.max(plane.speed, 16);
    plane.heading += (clamp(turnRate, -0.85, 0.85) + plane.rudder * 0.12) * dt;
    // Smoothed G so the meter (and the overstress check) reads the
    // manoeuvre, not frame-to-frame stick jitter.
    const gTarget = 1 / Math.max(0.32, Math.cos(plane.roll)) +
      controls.pitch * plane.speed * 0.006;
    plane.gForce += (gTarget - plane.gForce) * Math.min(1, dt * 6);
    if (plane.gForce > 4.6) {
      plane.hull = Math.max(0, plane.hull - (plane.gForce - 4.6) * dt * 6);
      events.push({ type: 'overstress' });
    }
  } else {
    plane.roll += (0 - plane.roll) * Math.min(1, dt * 5);
    plane.pitch += (0 - plane.pitch) * Math.min(1, dt * 5);
    plane.stalled = false;
    plane.gForce = 1;
    // Nosewheel steering at taxi speed, rudder as speed builds.
    const steer = (controls.roll * 0.5 + plane.rudder) *
      clamp(14 / Math.max(plane.speed, 4), 0.14, 1);
    plane.heading += steer * dt * (plane.speed > 1 ? 1 : 0);
  }

  // --- Energy: thrust, drag, gravity along the flight path ----------------
  const gearDrag = plane.gearTravel * 1.15;
  const flapDrag = plane.flaps * 0.85;
  const parasiteDrag = 0.00155 * plane.speed * plane.speed;
  const thrust = plane.throttle * 15.5 * (plane.fuel > 0 ? 1 : 0);
  const gravityAlongPath = plane.onGround ? 0 : Math.sin(plane.pitch) * 7.4;
  let accel = thrust - parasiteDrag - gearDrag - flapDrag - gravityAlongPath;
  if (plane.onGround) {
    accel -= 0.55; // rolling resistance
    if (controls.brake) accel -= 9;
    if (plane.speed > 33 && controls.pitch > 0.15) {
      plane.onGround = false;
      plane.pitch = 0.14;
      events.push({ type: 'liftoff' });
    }
  }
  plane.speed = clamp(plane.speed + accel * dt, 0, 108);

  // --- Vertical motion: flight-path climb minus stall sink ----------------
  const liftSink = plane.stalled ? (stallSpeedFor(plane) - plane.speed) * 0.55 + 2.4 : 0;
  let targetVertical = plane.onGround
    ? 0
    : plane.speed * Math.sin(plane.pitch) - liftSink;
  // Ground effect: within a wingspan of the surface the cushion of air
  // under the wing softens the sink, so a held-off flare floats gently
  // onto the strip instead of dropping the last few metres.
  if (!plane.onGround && !plane.stalled && targetVertical < 0) {
    const cushion = clamp(1 - heightAboveGround / 14, 0, 1);
    targetVertical *= 1 - cushion * 0.38;
  }
  plane.verticalSpeed += (targetVertical - plane.verticalSpeed) * Math.min(1, dt * 3.2);

  // --- Integrate position --------------------------------------------------
  const groundSpeedX = Math.sin(plane.heading) * plane.speed * Math.cos(plane.pitch);
  const groundSpeedZ = -Math.cos(plane.heading) * plane.speed * Math.cos(plane.pitch);
  const windFactor = plane.onGround ? 0 : 1;
  plane.x += (groundSpeedX + plane.windX * windFactor) * dt;
  plane.z += (groundSpeedZ + plane.windZ * windFactor) * dt;
  plane.y += plane.verticalSpeed * dt;
  plane.propAngle += dt * (6 + plane.throttle * 95 + plane.speed * 0.35);
  if (!plane.onGround) plane.airTime += dt;

  // Fuel burns with throttle; a stopped aeroplane on the strip refuels and
  // the ground crew patches the hull.
  plane.fuel = clamp(plane.fuel - dt * (0.05 + plane.throttle * 0.34), 0, 100);
  if (plane.onGround && plane.speed < 2.5 && isOnRunway(plane.x, plane.z, 26)) {
    if (plane.fuel < 100) plane.fuel = clamp(plane.fuel + dt * 16, 0, 100);
    if (plane.hull < 100) plane.hull = clamp(plane.hull + dt * 7, 0, 100);
  }

  // --- Ground contact: landing, scrape or crash ---------------------------
  const groundNow = terrainHeightAt(plane.x, plane.z);
  const wheelHeight = 1.7;
  if (!plane.onGround && plane.y <= groundNow + wheelHeight && plane.verticalSpeed <= 2) {
    judgeTouchdown(plane, groundNow, events);
  }
  if (plane.onGround) {
    plane.y = groundNow + wheelHeight;
    plane.verticalSpeed = 0;
    // Rolling into a hillside or the sea ends the sortie.
    if (groundNow < 2 && plane.speed > 6) {
      crashAircraft(plane, 'You ditched in the water.', events);
    } else if (terrainSlopeAt(plane.x, plane.z) > 0.85 && plane.speed > 18) {
      crashAircraft(plane, 'The slope was too steep to roll on.', events);
    }
  }
  if (heightAboveGround > 2600) plane.y = groundHere + 2600; // soft ceiling
}

function judgeTouchdown(plane, groundNow, events) {
  const sink = -plane.verticalSpeed;
  const onStrip = isOnRunway(plane.x, plane.z, 4);
  // Angular distance to the nearer runway direction (36 or 18).
  const headingErr = Math.min(
    Math.abs(((headingDegrees(plane) + 180) % 360) - 180),
    Math.abs(headingDegrees(plane) - 180),
  );
  const aligned = headingErr < 14;
  const bankDeg = Math.abs(plane.roll) * 180 / Math.PI;
  plane.touchdown = {
    sinkRate: sink, speed: plane.speed, onRunway: onStrip,
    aligned, bankDeg, centreOffset: Math.abs(plane.x - RUNWAY.x),
    headingError: headingErr,
  };

  if (!plane.gearDown || plane.gearTravel < 0.85) {
    plane.hull = Math.max(0, plane.hull - 34);
    events.push({ type: 'belly-landing' });
    if (sink > 7 || plane.hull <= 0) {
      crashAircraft(plane, 'A gear-up arrival tore the belly open.', events);
      return;
    }
  } else if (sink > 10.5 || bankDeg > 42) {
    crashAircraft(plane, sink > 10.5
      ? 'You arrived far too fast vertically.'
      : 'A wingtip dug in and cartwheeled the Kestrel.', events);
    return;
  } else if (sink > 5.2) {
    plane.hull = Math.max(0, plane.hull - (sink - 5.2) * 9);
    events.push({ type: 'hard-landing', sink });
  } else if (!onStrip && terrainSlopeAt(plane.x, plane.z) > 0.5 && plane.speed > 26) {
    plane.hull = Math.max(0, plane.hull - 22);
    events.push({ type: 'rough-field', sink });
  }
  if (plane.hull <= 0) {
    crashAircraft(plane, 'The airframe gave up.', events);
    return;
  }
  plane.onGround = true;
  plane.y = groundNow + 1.7;
  plane.verticalSpeed = 0;
  events.push({ type: 'touchdown', ...plane.touchdown });
}

function crashAircraft(plane, reason, events) {
  plane.crashed = true;
  plane.crashReason = reason;
  plane.hull = 0;
  plane.speed = 0;
  events.push({ type: 'crash', reason });
}

// Landing grade used by the precision-landing sortie and the debrief.
export function gradeLanding(touchdown) {
  if (!touchdown || !touchdown.onRunway) return { label: 'Off the strip', points: 0 };
  let points = 1000;
  points -= Math.max(0, touchdown.sinkRate - 1.2) * 150;
  points -= touchdown.centreOffset * 11;
  points -= Math.max(0, touchdown.speed - 34) * 9;
  if (!touchdown.aligned) points -= 260;
  points = Math.max(60, Math.round(points));
  const label = points > 880 ? 'Greased it on'
    : points > 700 ? 'A tidy arrival'
    : points > 460 ? 'Firm, but fair'
    : 'The island felt that one';
  return { label, points };
}
