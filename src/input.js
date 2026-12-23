// Turns keyboard and gamepad input into abstract actions:
//   up / down / left / right / select / back / playPause / seekBack / seekForward
// The handler returns true if it consumed the action; for keyboard input we
// then suppress the key so the page doesn't also act on it.
(function (root) {
  'use strict';
  const VN = (root.VideoNav = root.VideoNav || {});

  const KEY_ACTIONS = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    Enter: 'select',
    Escape: 'back',
    Backspace: 'back',
    ' ': 'playPause',
    k: 'playPause',
    j: 'seekBack',
    l: 'seekForward',
    s: 'skip',
  };

  // Standard Gamepad mapping (https://w3c.github.io/gamepad/#remapping),
  // which is what Chrome reports for the Steam Deck's virtual Xbox pad.
  const BUTTON_ACTIONS = {
    0: 'select', // A
    1: 'back', // B
    2: 'playPause', // X
    3: 'skip', // Y: skip intro / next episode
    4: 'seekBack', // LB
    5: 'seekForward', // RB
    9: 'playPause', // Start / Menu
    12: 'up',
    13: 'down',
    14: 'left',
    15: 'right',
  };
  const REPEATABLE = new Set(['up', 'down', 'left', 'right', 'seekBack', 'seekForward']);
  const REPEAT_DELAY_MS = 380;
  const REPEAT_INTERVAL_MS = 110;
  const STICK_THRESHOLD = 0.55;

  // If Steam Input is configured to send both a key and a gamepad button for
  // the same physical press, we'd see the action twice. Drop a repeat of the
  // same action arriving from the *other* source within this window.
  const DEDUPE_MS = 60;

  function isEditable(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') {
      const t = (el.type || 'text').toLowerCase();
      return !['button', 'checkbox', 'radio', 'submit', 'reset', 'image', 'range', 'color', 'file'].includes(t);
    }
    return false;
  }

  class Input {
    constructor(handler) {
      this.handler = handler;
      this.last = { action: null, source: null, time: 0 };
      this.held = {}; // action -> {since, lastFire}
      this.polling = false;
    }

    emit(action, source) {
      const now = performance.now();
      const l = this.last;
      if (l.action === action && l.source !== source && now - l.time < DEDUPE_MS) {
        return true; // treat as consumed so the duplicate key is suppressed too
      }
      this.last = { action, source, time: now };
      return this.handler(action, source);
    }

    start({ keyboard = true, gamepad = true } = {}) {
      if (keyboard) window.addEventListener('keydown', (e) => this.onKey(e), true);
      if (gamepad) {
        window.addEventListener('gamepadconnected', () => this.startPolling());
        // A pad may already be connected (gamepadconnected only fires once the
        // page has seen a button press, but getGamepads may already list it).
        this.startPolling();
      }
    }

    onKey(e) {
      if (!e.isTrusted || e.ctrlKey || e.metaKey || e.altKey) return;
      const action = KEY_ACTIONS[e.key];
      if (!action) return;
      // While typing in a field, only let navigation keys that can't mean
      // anything inside a single-line field escape from it.
      if (isEditable(e.target) && !['up', 'down', 'back'].includes(action)) return;
      if (isEditable(e.target) && action === 'back' && e.key === 'Backspace') return;
      if (this.emit(action, 'keyboard')) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }

    startPolling() {
      if (this.polling || !navigator.getGamepads) return;
      this.polling = true;
      const tick = () => {
        this.pollOnce(performance.now());
        if (this.polling) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    // Visible for tests.
    pollOnce(now) {
      const pressed = new Set();
      for (const pad of navigator.getGamepads()) {
        if (!pad || !pad.connected) continue;
        for (const [idx, action] of Object.entries(BUTTON_ACTIONS)) {
          if (pad.buttons[idx] && pad.buttons[idx].pressed) pressed.add(action);
        }
        const [x = 0, y = 0] = pad.axes;
        if (x <= -STICK_THRESHOLD) pressed.add('left');
        if (x >= STICK_THRESHOLD) pressed.add('right');
        if (y <= -STICK_THRESHOLD) pressed.add('up');
        if (y >= STICK_THRESHOLD) pressed.add('down');
      }
      for (const action of Object.keys(this.held)) {
        if (!pressed.has(action)) delete this.held[action];
      }
      for (const action of pressed) {
        const h = this.held[action];
        if (!h) {
          this.held[action] = { since: now, lastFire: now };
          this.emit(action, 'gamepad');
        } else if (
          REPEATABLE.has(action) &&
          now - h.since >= REPEAT_DELAY_MS &&
          now - h.lastFire >= REPEAT_INTERVAL_MS
        ) {
          h.lastFire = now;
          this.emit(action, 'gamepad');
        }
      }
    }
  }

  VN.Input = Input;
  VN.isEditable = isEditable;
  VN.KEY_ACTIONS = KEY_ACTIONS;
})(globalThis);
