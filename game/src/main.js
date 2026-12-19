// Skylark Isle — game orchestration: screens (menu, flying, pause, help,
// debrief), mission logic, cargo crates, particles, screenshot poses and
// the main loop that ties terrain, flight model, rendering, HUD and audio.

import { buildIslandTerrain, plantIslandScenery, terrainHeightAt } from './terrain.js';
import {
  createAircraftState, placeAircraft, stepFlightModel, gradeLanding,
} from './flight-model.js';
import { MISSIONS, FREE_FLIGHT, createMissionRun, currentObjective, medalForScore, formatClock } from './missions.js';
import { createPilotInput, readFlightControls } from './input.js';
import { createFlightAudio } from './audio.js';
import { paletteForTimeOfDay, drawSkyAndSun } from './render-sky.js';
import { createCameraRig, drawIslandWorld } from './render-world.js';
import { drawAircraft, drawAircraftShadow, drawCockpitFrame } from './aircraft.js';
import { drawFlightHud } from './hud.js';
import { drawGlassPanel } from './instruments.js';

const canvas = document.getElementById('sky-canvas');
const ctx = canvas.getContext('2d');
const bootNote = document.getElementById('boot-note');

buildIslandTerrain();
plantIslandScenery();

const plane = createAircraftState();
const input = createPilotInput(canvas);
const audio = createFlightAudio();
const cameraRig = createCameraRig();

const game = {
  mode: 'menu', // menu | flying | paused | complete | crashed
  showHelp: false,
  selectedMission: 0,
  run: createMissionRun(MISSIONS[0]),
  timeOfDay: MISSIONS[0].timeOfDay,
  timeSeconds: 0,
  crates: [],
  particles: [],
  finishTimer: 0,
  crashTimer: 0,
  menuOrbitAngle: 2.4,
  gateArmed: true,
  warnCooldown: 0,
  shotMode: null,
};

function startSortie(mission) {
  game.run = createMissionRun(mission);
  game.timeOfDay = mission.timeOfDay;
  game.crates = [];
  game.particles = [];
  game.finishTimer = 0;
  game.crashTimer = 0;
  game.gateArmed = true;
  placeAircraft(plane, { ...mission.start });
  cameraRig.mode = 'chase';
  cameraRig.snapTo(plane);
  game.mode = 'flying';
  game.showHelp = false;
}

function toast(message, seconds) {
  game.run.message = message;
  game.run.messageUntil = game.timeSeconds + (seconds || 3.2);
}

function spawnParticles(x, y, z, count, colour, speed, size, life) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.75);
    game.particles.push({
      x, y, z,
      vx: Math.cos(a) * v, vy: Math.random() * speed * 0.55, vz: Math.sin(a) * v,
      life: 1, decay: 1 / (life * (0.6 + Math.random() * 0.7)),
      colour, size: size * (0.6 + Math.random() * 0.8),
    });
  }
}

function completeObjective(points, message) {
  const objective = currentObjective(game.run);
  if (objective) objective.done = true;
  game.run.combo += 1;
  game.run.score += points;
  game.run.index += 1;
  game.gateArmed = true;
  if (game.run.index >= game.run.objectives.length && game.run.objectives.length > 0) {
    finishSortie();
  } else {
    toast(message);
  }
}

function finishSortie() {
  const run = game.run;
  run.finished = true;
  const timeBonus = run.mission.parTime
    ? Math.max(0, Math.round((run.mission.parTime - run.elapsed) * 5)) : 0;
  const careBonus = Math.round(plane.fuel * 2 + plane.hull * 2);
  run.score += timeBonus + careBonus;
  run.timeBonus = timeBonus;
  run.careBonus = careBonus;
  game.finishTimer = 2.4;
  toast('Sortie complete — well flown!', 3);
  audio.fanfare();
}

function dropCargoCrate() {
  const objective = currentObjective(game.run);
  if (!objective || objective.kind !== 'drop' || plane.onGround) {
    toast('No cargo drop called for right now.');
    return;
  }
  const forwardX = Math.sin(plane.heading), forwardZ = -Math.cos(plane.heading);
  game.crates.push({
    x: plane.x + forwardX * 3, y: plane.y - 2.4, z: plane.z + forwardZ * 3,
    vx: forwardX * plane.speed * 0.92, vy: plane.verticalSpeed - 1,
    vz: forwardZ * plane.speed * 0.92,
    landed: false, judged: false,
  });
  game.run.cratesDropped += 1;
  audio.cargoAway();
  toast('Crate away — watch the parachute drift.');
}

function updateCrates(dt) {
  for (const crate of game.crates) {
    if (crate.landed) continue;
    crate.vy = Math.max(crate.vy - 9.8 * dt, -9.5); // parachute terminal sink
    crate.vx += (plane.windX - crate.vx) * dt * 0.35;
    crate.vz += (plane.windZ - crate.vz) * dt * 0.35;
    crate.x += crate.vx * dt;
    crate.y += crate.vy * dt;
    crate.z += crate.vz * dt;
    const ground = terrainHeightAt(crate.x, crate.z);
    if (crate.y <= ground + 1.6) {
      crate.y = ground + 1.6;
      crate.landed = true;
      spawnParticles(crate.x, crate.y + 1, crate.z, 16, '214,196,150', 5, 2.6, 1.1);
      if (!crate.judged) {
        crate.judged = true;
        const objective = currentObjective(game.run);
        if (objective && objective.kind === 'drop') {
          const miss = Math.hypot(crate.x - objective.x, crate.z - objective.z);
          if (miss <= objective.radius) {
            const points = Math.round(850 - (miss / objective.radius) * 380);
            audio.checkpointBlip();
            completeObjective(points,
              miss < 30 ? `Bullseye! Crate ${Math.round(miss)} m from the marker.`
                : `Delivered, ${Math.round(miss)} m from the marker.`);
          } else {
            game.run.combo = 0;
            game.run.score = Math.max(0, game.run.score - 120);
            toast(`Crate missed by ${Math.round(miss - objective.radius)} m — line up and drop again.`);
          }
        }
      }
    }
  }
}

function updateMissionObjectives(dt) {
  const run = game.run;
  if (run.finished || run.objectives.length === 0) return;
  run.elapsed += dt;
  const objective = currentObjective(run);
  if (!objective) return;
  const dist = Math.hypot(plane.x - objective.x, plane.y - objective.y, plane.z - objective.z);

  if (objective.kind === 'ring' || objective.kind === 'gate') {
    if (dist > objective.radius * 1.7) game.gateArmed = true;
    if (dist < objective.radius * 0.98 && game.gateArmed) {
      if (objective.kind === 'gate' && plane.y > objective.ceiling) {
        game.gateArmed = false;
        if (game.warnCooldown <= 0) {
          toast('Too high — the gate only counts under the ceiling.');
          game.warnCooldown = 4;
        }
      } else {
        const centred = dist < objective.radius * 0.38;
        const points = 300 + run.combo * 50 + (centred ? 150 : 0);
        spawnParticles(objective.x, objective.y, objective.z, 34, '255,214,110', 13, 2.2, 1.2);
        audio.ringChime(run.combo);
        completeObjective(points, centred ? 'Dead centre through the ring!' : 'Through the ring!');
      }
    }
  } else if (objective.kind === 'checkpoint') {
    if (dist < objective.radius) {
      spawnParticles(objective.x, objective.y, objective.z, 26, '150,225,255', 12, 2.2, 1.1);
      audio.checkpointBlip();
      completeObjective(280 + run.combo * 40, 'Checkpoint — keep the speed on!');
    }
  }
  game.warnCooldown = Math.max(0, game.warnCooldown - dt);
}

function handleFlightEvents(events) {
  for (const event of events) {
    if (event.type === 'liftoff') {
      toast('Airborne. Gear up with G when ready.');
    } else if (event.type === 'touchdown') {
      audio.touchdownThud(event.sinkRate > 4);
      spawnParticles(plane.x, plane.y - 1, plane.z, 22, '222,210,180', 7, 2.8, 1.2);
      const objective = currentObjective(game.run);
      if (objective && objective.kind === 'land' && event.onRunway && !game.run.finished) {
        const grade = gradeLanding(event);
        game.run.landingGrade = grade;
        completeObjective(grade.points, `${grade.label} — touchdown ${event.sinkRate.toFixed(1)} m/s.`);
      } else if (event.onRunway) {
        const grade = gradeLanding(event);
        toast(`${grade.label}. Slow to a stop to refuel and repair.`);
      } else {
        toast('Down in a field. Take off again when ready.');
      }
    } else if (event.type === 'hard-landing') {
      toast(`Hard arrival at ${event.sink.toFixed(1)} m/s — the hull felt that.`);
    } else if (event.type === 'belly-landing') {
      toast('Gear-up landing! The belly is scraping.');
    } else if (event.type === 'rough-field') {
      toast('Rough ground — that bent something.');
    } else if (event.type === 'crash') {
      audio.crashNoise();
      spawnParticles(plane.x, plane.y + 2, plane.z, 60, '255,140,80', 15, 3.4, 1.8);
      spawnParticles(plane.x, plane.y + 2, plane.z, 40, '90,90,96', 9, 4.2, 2.6);
      game.crashTimer = 2.2;
    }
  }
}

function updateParticles(dt) {
  for (const particle of game.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    particle.vy -= dt * 2.2;
    particle.life -= particle.decay * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  // Wingtip vapour in hard turns, smoke from a hurt engine.
  if (game.mode === 'flying' && !plane.onGround && !plane.crashed) {
    if (Math.abs(plane.roll) > 0.62 || plane.gForce > 2.3) {
      const rightX = Math.cos(plane.heading), rightZ = Math.sin(plane.heading);
      for (const side of [-1, 1]) {
        game.particles.push({
          x: plane.x + rightX * side * 6, y: plane.y, z: plane.z + rightZ * side * 6,
          vx: 0, vy: -0.4, vz: 0, life: 0.8, decay: 1.5,
          colour: '245,250,255', size: 1.5,
        });
      }
    }
    if (plane.hull < 45 && Math.random() < 0.55) {
      game.particles.push({
        x: plane.x, y: plane.y + 0.6, z: plane.z,
        vx: -Math.sin(plane.heading) * 6, vy: 1.6, vz: Math.cos(plane.heading) * 6,
        life: 1, decay: 0.8, colour: '70,70,76', size: 2.6,
      });
    }
  }
}

function updateMenuOrbit(dt) {
  game.menuOrbitAngle += dt * 0.028;
  const a = game.menuOrbitAngle;
  plane.x = Math.cos(a) * 1950;
  plane.z = -250 + Math.sin(a) * 1950;
  plane.y = 335 + Math.sin(game.timeSeconds * 0.24) * 26;
  // Tangent heading for the circuit, banked into the turn.
  plane.heading = Math.atan2(-Math.sin(a), -Math.cos(a));
  plane.pitch = 0.015;
  plane.roll = 0.36;
  plane.speed = 56;
  plane.throttle = 0.74;
  plane.onGround = false;
  plane.gearDown = false;
  plane.gearTravel = 0;
  plane.propAngle += dt * 72;
  cameraRig.update(plane, dt);
}

function handleKeys() {
  const anyGesture = input.consumePress('Pointer') || input.keys.size > 0;
  if (anyGesture) audio.startOnGesture();

  if (game.mode === 'menu') {
    for (let i = 0; i < MISSIONS.length; i++) {
      if (input.consumePress(`Digit${i + 1}`)) game.selectedMission = i;
    }
    if (input.consumePress('Enter') || input.consumePress('Space')) {
      startSortie(MISSIONS[game.selectedMission]);
    } else if (input.consumePress('KeyF')) {
      startSortie(FREE_FLIGHT);
    } else if (input.consumePress('Pointer')) {
      startSortie(MISSIONS[game.selectedMission]);
    }
    return;
  }
  if (input.consumePress('KeyH')) game.showHelp = !game.showHelp;
  if (game.mode === 'flying') {
    if (input.consumePress('KeyP') || input.consumePress('Escape')) game.mode = 'paused';
    if (input.consumePress('KeyG')) {
      plane.gearDown = !plane.gearDown;
      toast(plane.gearDown ? 'Gear coming down.' : 'Gear up — cleaner and faster.');
    }
    if (input.consumePress('KeyF')) {
      plane.flaps = (plane.flaps + 1) % 3;
      toast(`Flaps ${plane.flaps === 0 ? 'up' : plane.flaps === 1 ? 'take-off' : 'full landing'}.`);
    }
    if (input.consumePress('KeyC')) {
      cameraRig.mode = cameraRig.mode === 'chase' ? 'cockpit' : 'chase';
      toast(cameraRig.mode === 'cockpit' ? 'Cockpit view.' : 'Chase view.');
    }
    if (input.consumePress('Space')) dropCargoCrate();
    if (input.consumePress('KeyR')) startSortie(game.run.mission);
  } else if (game.mode === 'paused') {
    if (input.consumePress('KeyP') || input.consumePress('Escape') || input.consumePress('Enter')) {
      game.mode = 'flying';
    }
    if (input.consumePress('KeyR')) startSortie(game.run.mission);
    if (input.consumePress('KeyM')) { game.mode = 'menu'; game.run = createMissionRun(MISSIONS[game.selectedMission]); }
  } else if (game.mode === 'complete') {
    if (input.consumePress('Enter') || input.consumePress('Pointer')) {
      const nextIndex = MISSIONS.indexOf(game.run.mission) + 1;
      if (nextIndex > 0 && nextIndex < MISSIONS.length) {
        game.selectedMission = nextIndex;
        startSortie(MISSIONS[nextIndex]);
      } else {
        game.mode = 'menu';
      }
    }
    if (input.consumePress('KeyR')) startSortie(game.run.mission);
    if (input.consumePress('Escape')) game.mode = 'menu';
  } else if (game.mode === 'crashed') {
    if (input.consumePress('Enter') || input.consumePress('KeyR') || input.consumePress('Pointer')) {
      startSortie(game.run.mission);
    }
    if (input.consumePress('Escape')) game.mode = 'menu';
  }
}

function stepGame(dt) {
  game.timeSeconds += dt;
  handleKeys();
  if (game.mode === 'menu') {
    updateMenuOrbit(dt);
    updateParticles(dt);
    return;
  }
  if (game.mode === 'paused' || game.showHelp) return;

  if (game.mode === 'flying' || game.mode === 'complete' || game.mode === 'crashed') {
    const controls = game.mode === 'flying'
      ? readFlightControls(input)
      : { pitch: 0, roll: 0, rudder: 0, throttleDelta: -0.4, brake: true };
    const events = [];
    stepFlightModel(plane, controls, dt, events);
    handleFlightEvents(events);
    cameraRig.update(plane, dt);
    updateCrates(dt);
    updateParticles(dt);
    if (game.mode === 'flying') {
      updateMissionObjectives(dt);
      if (plane.stalled && !plane.onGround) audio.stallWarning();
      if (game.finishTimer > 0) {
        game.finishTimer -= dt;
        if (game.finishTimer <= 0) game.mode = 'complete';
      }
      if (plane.crashed) {
        game.crashTimer -= dt;
        if (game.crashTimer <= 0) game.mode = 'crashed';
      }
    }
  }
  audio.updateEngine(plane, game.mode === 'flying' && !plane.crashed);
}

// --- Screens ----------------------------------------------------------------

function drawCentredPanel(width, height, panelW, panelH) {
  const x = width / 2 - panelW / 2, y = height / 2 - panelH / 2;
  ctx.fillStyle = 'rgba(6,16,28,0.42)';
  ctx.fillRect(0, 0, width, height);
  drawGlassPanel(ctx, x, y, panelW, panelH, 18);
  return { x, y };
}

function drawMenuScreen(width, height) {
  const panelW = Math.min(760, width - 60), panelH = 560;
  const { x, y } = drawCentredPanel(width, height, panelW, panelH);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 54px Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('SKYLARK ISLE', width / 2, y + 58);
  ctx.font = '700 19px Arial, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('One island · one Kestrel · six sorties from dawn to dusk', width / 2, y + 98);
  ctx.textAlign = 'left';
  MISSIONS.forEach((mission, i) => {
    const rowY = y + 142 + i * 47;
    const selected = i === game.selectedMission;
    if (selected) {
      ctx.fillStyle = 'rgba(255,196,64,0.20)';
      ctx.beginPath();
      ctx.roundRect(x + 36, rowY - 20, panelW - 72, 42, 9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,209,102,0.85)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.font = '800 19px Arial, sans-serif';
    ctx.fillStyle = selected ? '#ffe9b0' : '#eaf6ff';
    ctx.fillText(`${i + 1}. ${mission.name.split('· ')[1] || mission.name}`, x + 52, rowY, 238);
    ctx.font = '600 14.5px Arial, sans-serif';
    ctx.fillStyle = 'rgba(205,232,250,0.88)';
    ctx.fillText(mission.brief, x + 306, rowY, panelW - 452);
    ctx.textAlign = 'right';
    ctx.font = '700 14px Arial, sans-serif';
    ctx.fillStyle = '#9fd8f8';
    ctx.fillText(`par ${formatClock(mission.parTime)}`, x + panelW - 52, rowY);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.font = '800 20px Arial, sans-serif';
  ctx.fillStyle = '#8fe3ff';
  ctx.fillText('Press 1–6 to choose · Enter or click to fly · F for free flight', width / 2, y + panelH - 66);
  ctx.font = '600 16px Arial, sans-serif';
  ctx.fillStyle = 'rgba(220,240,255,0.92)';
  ctx.fillText('Arrows / mouse steer · W/S throttle · G gear · F flaps · Space drop cargo · H help',
    width / 2, y + panelH - 34);
}

function drawHelpScreen(width, height) {
  const { x, y } = drawCentredPanel(width, height, 680, 500);
  ctx.textAlign = 'center';
  ctx.font = '800 34px Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('FLYING THE KESTREL', width / 2, y + 48);
  const lines = [
    ['Pitch & roll', 'Arrow keys, A/D, or move the mouse'],
    ['Throttle', 'W / S or Shift / Ctrl — energy is life'],
    ['Rudder', 'Q / E for crosswinds and taxi steering'],
    ['Flaps', 'F cycles up · take-off · landing (slower stall)'],
    ['Landing gear', 'G — belly landings hurt; gear adds drag'],
    ['Brakes', 'B on the ground roll'],
    ['Drop cargo', 'Space, over the marked clearing'],
    ['Camera', 'C chase / cockpit · P pause · R restart'],
    ['', ''],
    ['Stall', 'Too slow and the wing lets go: nose down, power on'],
    ['Fuel & hull', 'Land on the strip and stop to refuel and repair'],
    ['Landing', 'Gentle sink, centreline, touchdown zone = points'],
  ];
  ctx.font = '600 18px Arial, sans-serif';
  lines.forEach(([label, text], i) => {
    const ly = y + 104 + i * 31;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd166';
    ctx.font = '800 17px Arial, sans-serif';
    ctx.fillText(label, x + 205, ly);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#eaf6ff';
    ctx.font = '600 17px Arial, sans-serif';
    ctx.fillText(text, x + 228, ly);
  });
  ctx.textAlign = 'center';
  ctx.font = '700 17px Arial, sans-serif';
  ctx.fillStyle = '#8fe3ff';
  ctx.fillText('Press H to return to the sky', width / 2, y + 468);
}

function drawPauseScreen(width, height) {
  const { y } = drawCentredPanel(width, height, 520, 300);
  ctx.textAlign = 'center';
  ctx.font = '800 42px Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PAUSED', width / 2, y + 66);
  ctx.font = '600 19px Arial, sans-serif';
  ctx.fillStyle = '#dff2ff';
  ctx.fillText(game.run.mission.name, width / 2, y + 112);
  ctx.fillText(`Score ${game.run.score} · time ${formatClock(game.run.elapsed)}`, width / 2, y + 146);
  ctx.font = '700 18px Arial, sans-serif';
  ctx.fillStyle = '#8fe3ff';
  ctx.fillText('P / Enter resume · R restart sortie · M menu', width / 2, y + 216);
  ctx.fillText('H flying help', width / 2, y + 250);
}

function drawCompleteScreen(width, height) {
  const run = game.run;
  const { y } = drawCentredPanel(width, height, 620, 430);
  ctx.textAlign = 'center';
  ctx.font = '800 40px Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('SORTIE COMPLETE', width / 2, y + 58);
  ctx.font = '800 30px Arial, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`★ ${medalForScore(run)} ★`, width / 2, y + 108);
  ctx.font = '600 20px Arial, sans-serif';
  ctx.fillStyle = '#eaf6ff';
  const rows = [
    run.mission.name,
    `Final score  ${run.score}`,
    `Time  ${formatClock(run.elapsed)}  (par ${formatClock(run.mission.parTime)})`,
    `Time bonus  +${run.timeBonus || 0}   ·   Fuel & hull care  +${run.careBonus || 0}`,
    run.landingGrade ? `Landing: ${run.landingGrade.label}` : `Objectives  ${run.objectives.length}/${run.objectives.length}`,
  ];
  rows.forEach((row, i) => ctx.fillText(row, width / 2, y + 158 + i * 36));
  ctx.font = '800 20px Arial, sans-serif';
  ctx.fillStyle = '#8fe3ff';
  const hasNext = MISSIONS.indexOf(run.mission) + 1 < MISSIONS.length;
  ctx.fillText(hasNext ? 'Enter — next sortie · R fly it again · Esc menu'
    : 'Enter — back to the job board · R fly it again', width / 2, y + 392);
}

function drawCrashedScreen(width, height) {
  const { y } = drawCentredPanel(width, height, 620, 360);
  ctx.textAlign = 'center';
  ctx.font = '800 42px Arial, sans-serif';
  ctx.fillStyle = '#ff8a70';
  ctx.fillText('THE KESTREL IS DOWN', width / 2, y + 64);
  ctx.font = '600 20px Arial, sans-serif';
  ctx.fillStyle = '#eaf6ff';
  ctx.fillText(plane.crashReason || 'The island collected its debt.', width / 2, y + 118, 540);
  ctx.fillText(`Score ${game.run.score} · survived ${formatClock(game.run.elapsed)}`, width / 2, y + 162);
  ctx.font = '600 17px Arial, sans-serif';
  ctx.fillStyle = 'rgba(210,235,250,0.9)';
  ctx.fillText('The ground crew will have her patched by morning.', width / 2, y + 204);
  ctx.font = '800 20px Arial, sans-serif';
  ctx.fillStyle = '#8fe3ff';
  ctx.fillText('Enter / R — fly the sortie again · Esc menu', width / 2, y + 292);
}

// --- Screenshot poses -------------------------------------------------------
// Deterministic photogenic states rendered by the normal loop, frozen so a
// headless capture is stable. ?shot=cover | rings | landing | mission

function applyShotPose(shot) {
  game.shotMode = shot;
  game.mode = 'flying';
  if (shot === 'cover') {
    startSortie(MISSIONS[0]);
    placeAircraft(plane, {
      x: -40, y: 200, z: 1030, heading: 0.03, pitch: 0.025, roll: -0.07,
      speed: 54, throttle: 0.74, gearDown: false, fuel: 86, hull: 100, propAngle: 0.7,
    });
    game.run.score = 0;
    game.run.elapsed = 18;
    game.timeSeconds = 12.4;
  } else if (shot === 'rings') {
    startSortie(MISSIONS[0]);
    game.run.index = 2;
    game.run.objectives[0].done = true;
    game.run.objectives[1].done = true;
    game.run.score = 950;
    game.run.elapsed = 52;
    placeAircraft(plane, {
      x: -1115, y: 256, z: -545, heading: -0.2, pitch: 0.045, roll: -0.68,
      speed: 59, throttle: 0.82, gearDown: false, fuel: 74, hull: 100, propAngle: 2.1,
      gForce: 1.3,
    });
    game.timeSeconds = 31.7;
  } else if (shot === 'landing') {
    startSortie(MISSIONS[3]);
    game.run.elapsed = 64;
    placeAircraft(plane, {
      x: 14, y: 80, z: 835, heading: -0.018, pitch: 0.035, roll: 0.05,
      speed: 37, throttle: 0.3, gearDown: true, flaps: 2, fuel: 63, hull: 96, propAngle: 4.0,
    });
    game.timeSeconds = 47.2;
  } else if (shot === 'mission') {
    startSortie(MISSIONS[5]);
    game.run.index = 2;
    game.run.objectives[0].done = true;
    game.run.objectives[1].done = true;
    game.run.score = 1150;
    game.run.elapsed = 96;
    placeAircraft(plane, {
      x: 1680, y: 332, z: 330, heading: -0.72, pitch: 0.01, roll: 0.2,
      speed: 52, throttle: 0.68, gearDown: false, fuel: 41, hull: 100, propAngle: 1.2,
      gForce: 1.05,
    });
    game.crates = [{
      x: 1435, y: 252, z: -60, vx: -18, vy: -9, vz: -12, landed: false, judged: false,
    }];
    game.timeSeconds = 83.5;
  }
  game.run.messageUntil = 0;
  cameraRig.mode = 'chase';
  cameraRig.snapTo(plane);
}

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) applyShotPose(shotParam);
else {
  placeAircraft(plane, { x: 0, y: 335, z: -2200, heading: 0, speed: 56, throttle: 0.74, gearDown: false });
  cameraRig.snapTo(plane);
}
if (bootNote) bootNote.remove();

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function renderFrame() {
  const width = canvas.width, height = canvas.height;
  const palette = paletteForTimeOfDay(game.timeOfDay);
  const camera = cameraRig.build(width, height, plane, game.timeSeconds);
  drawSkyAndSun(ctx, camera, palette, game.timeSeconds);
  drawIslandWorld(ctx, camera, palette, game.run,
    { crates: game.crates, particles: game.particles }, game.timeSeconds);
  if (cameraRig.mode === 'chase' || game.mode === 'menu') {
    drawAircraftShadow(ctx, camera, plane);
    drawAircraft(ctx, camera, plane, palette, game.timeSeconds);
  } else {
    drawCockpitFrame(ctx, width, height, plane, palette);
  }
  if (game.mode !== 'menu') {
    drawFlightHud(ctx, width, height, plane, game.run, camera, game.timeSeconds);
  }
  if (game.mode === 'menu') drawMenuScreen(width, height);
  else if (game.mode === 'paused') drawPauseScreen(width, height);
  else if (game.mode === 'complete') drawCompleteScreen(width, height);
  else if (game.mode === 'crashed') drawCrashedScreen(width, height);
  if (game.showHelp && game.mode !== 'menu') drawHelpScreen(width, height);
}

let lastTimestamp = performance.now();
function gameLoop(timestamp) {
  const dt = game.shotMode ? 0 : Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  if (!game.shotMode) stepGame(dt);
  renderFrame();
  requestAnimationFrame(gameLoop);
}
requestAnimationFrame(gameLoop);
