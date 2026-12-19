// Keyboard and mouse controls. Arrow keys (or A/D) fly the aeroplane, W/S or
// Shift/Ctrl work the throttle, and moving the mouse steers by pointer
// offset from screen centre until a key takes over again.

export function createPilotInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const input = {
    keys,
    mouseSteer: false,
    mouseX: 0, mouseY: 0,
    pointerDown: false,
    consumePress(code) {
      if (!pressed.has(code)) return false;
      pressed.delete(code);
      return true;
    },
    clearPresses() { pressed.clear(); },
  };

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) pressed.add(event.code);
    keys.add(event.code);
    if (event.code.startsWith('Arrow') || event.code === 'KeyA' || event.code === 'KeyD') {
      input.mouseSteer = false;
    }
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    input.mouseY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    input.mouseSteer = true;
  });
  canvas.addEventListener('mousedown', () => {
    input.pointerDown = true;
    pressed.add('Pointer');
  });
  window.addEventListener('mouseup', () => { input.pointerDown = false; });
  return input;
}

// Translate raw keys/pointer into flight-control demands for one frame.
export function readFlightControls(input) {
  const keys = input.keys;
  let pitch = 0, roll = 0, rudder = 0, throttleDelta = 0;
  if (keys.has('ArrowUp')) pitch += 1;
  if (keys.has('ArrowDown')) pitch -= 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
  if (keys.has('KeyQ')) rudder -= 1;
  if (keys.has('KeyE')) rudder += 1;
  if (keys.has('KeyW') || keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += 0.55;
  if (keys.has('KeyS') || keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= 0.55;
  if (input.mouseSteer && pitch === 0 && roll === 0) {
    const dead = 0.07;
    if (Math.abs(input.mouseX) > dead) roll = clampDemand((input.mouseX - Math.sign(input.mouseX) * dead) * 1.7);
    if (Math.abs(input.mouseY) > dead) pitch = clampDemand(-(input.mouseY - Math.sign(input.mouseY) * dead) * 1.55);
  }
  return {
    pitch, roll, rudder, throttleDelta,
    brake: keys.has('KeyB'),
  };
}

function clampDemand(v) { return v < -1 ? -1 : v > 1 ? 1 : v; }
