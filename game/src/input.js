// Keyboard + mouse input for EMBERVALE. One job: turn browser events into game actions.
// Pointer lock drives the third-person camera; keys drive movement and the craft menu.
export const ACTION = {
  ATTACK: 1 << 0,
  INTERACT: 1 << 1,
  CRAFT: 1 << 2,
  PAUSE: 1 << 3,
  JUMP: 1 << 4,
  EAT: 1 << 5,
  DRINK: 1 << 6,
  SPRINT: 1 << 7,
  COOK: 1 << 8,
};

export function createInput(canvas) {
  const keys = new Set();
  let lookDX = 0, lookDY = 0;
  let queued = 0;
  let locked = false;
  let hotbarSlot = -1;
  let craftSlot = -1;

  const KEY_ACTIONS = {
    KeyE: ACTION.INTERACT,
    KeyB: ACTION.CRAFT,
    KeyP: ACTION.PAUSE,
    Escape: ACTION.PAUSE,
    Space: ACTION.JUMP,
    KeyQ: ACTION.EAT,
    KeyF: ACTION.DRINK,
    KeyC: ACTION.COOK,
  };

  function onKeyDown(e) {
    if (e.repeat) return;
    keys.add(e.code);
    const a = KEY_ACTIONS[e.code];
    if (a) queued |= a;
    if (e.code.startsWith('Digit')) {
      const n = Number(e.code.slice(5));
      if (n >= 1 && n <= 6) hotbarSlot = n;
    }
    if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function onMouseDown(e) {
    if (e.button === 0) {
      // A click is always an action (start the game, chop, attack) AND, when the
      // pointer is not locked yet, a request to lock it for mouse-look. The first
      // click must never be swallowed by the lock request alone.
      if (!locked && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
      queued |= ACTION.ATTACK;
    }
  }
  function onMouseMove(e) {
    if (document.pointerLockElement === canvas) {
      lookDX += e.movementX || 0;
      lookDY += e.movementY || 0;
    }
  }
  function onLockChange() { locked = document.pointerLockElement === canvas; }
  function onBlur() { keys.clear(); }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onLockChange);
  window.addEventListener('blur', onBlur);

  return {
    get locked() { return locked; },
    /** WASD movement in camera space: x = strafe right, y = forward. */
    moveVector() {
      let x = 0, y = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    get sprinting() { return keys.has('ShiftLeft') || keys.has('ShiftRight'); },
    takeLook() {
      const out = { dx: lookDX, dy: lookDY };
      lookDX = 0; lookDY = 0;
      return out;
    },
    takeActions() {
      const out = queued;
      queued = 0;
      if (keys.has('ShiftLeft') || keys.has('ShiftRight')) return out | ACTION.SPRINT;
      return out;
    },
    takeHotbar() { const s = hotbarSlot; hotbarSlot = -1; return s; },
    takeCraftSlot() { const s = craftSlot; craftSlot = -1; return s; },
    queueCraftSlot(n) { craftSlot = n; },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onLockChange);
      window.removeEventListener('blur', onBlur);
    },
  };
}
