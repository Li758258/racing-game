// Input: keyboard, mouse clicks on canvas buttons, and touch pedals.
// The game reads a single `drive` object each frame; menus register their
// own click regions through `onCanvasClick`.
export function createInput(canvas) {
  const input = {
    keys: new Set(),
    // Edge-triggered presses, queued on keydown and drained by pressed():
    // a quick tap must not be lost when keyup lands before the next frame.
    pressedQueue: [],
    touch: { left: false, right: false, gas: false, brake: false },
    drive: { steer: 0, throttle: 0, brake: 0 },
    clickHandlers: [],
    // Set by main.js when the touch pedals should show.
    touchMode: false,
  };

  const KEYMAP = {
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    Space: 'brake',
    Enter: 'enter',
    Escape: 'escape',
    KeyP: 'pause',
    KeyM: 'mute',
    KeyR: 'restart',
  };

  window.addEventListener('keydown', (e) => {
    const action = KEYMAP[e.code];
    if (!action) return;
    if (['up', 'down', 'left', 'right', 'brake'].includes(action)) e.preventDefault();
    if (!e.repeat) {
      input.keys.add(action);
      input.pressedQueue.push(action);
    }
  });
  window.addEventListener('keyup', (e) => {
    const action = KEYMAP[e.code];
    if (action) input.keys.delete(action);
  });
  window.addEventListener('blur', () => input.keys.clear());

  // Touch: the pedals are DOM buttons; holding one sets the flag.
  function bindPedal(id, name) {
    const el = document.getElementById(id);
    if (!el) return;
    const on = (e) => {
      e.preventDefault();
      input.touch[name] = true;
    };
    const off = (e) => {
      e.preventDefault();
      input.touch[name] = false;
    };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('pointercancel', off);
  }
  bindPedal('pedal-left', 'left');
  bindPedal('pedal-right', 'right');
  bindPedal('pedal-gas', 'gas');
  bindPedal('pedal-brake', 'brake');
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) input.touchMode = true;

  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    for (const h of input.clickHandlers) h(x, y);
  });

  /** Read the current driving input from keys and pedals. */
  input.readDrive = function readDrive() {
    const k = input.keys;
    const t = input.touch;
    const left = k.has('left') || t.left;
    const right = k.has('right') || t.right;
    const gas = k.has('up') || t.gas;
    const brake = k.has('down') || k.has('brake') || t.brake;
    input.drive.steer = (right ? 1 : 0) - (left ? 1 : 0);
    input.drive.throttle = gas ? 1 : 0;
    input.drive.brake = brake ? 1 : 0;
    return input.drive;
  };

  /** True once when the key was pressed since the last check. */
  input.pressed = function pressed(action) {
    const i = input.pressedQueue.indexOf(action);
    if (i >= 0) {
      input.pressedQueue.splice(i, 1);
      return true;
    }
    return false;
  };

  input.onCanvasClick = function onCanvasClick(handler) {
    input.clickHandlers.push(handler);
  };

  return input;
}
