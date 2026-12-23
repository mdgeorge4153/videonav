// A fixed-position ring drawn over the focused element. We use an overlay
// rather than styling the element itself because streaming sites clip cards
// with overflow:hidden and override outline styles.
(function (root) {
  'use strict';
  const VN = (root.VideoNav = root.VideoNav || {});

  const PAD = 4;
  const MOVE_MS = 110;
  const EDGES = ['left', 'top', 'right', 'bottom'];
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  class Highlight {
    constructor() {
      this.target = null;
      this.hidden = false;
      this.box = document.createElement('div');
      this.box.setAttribute('data-videonav', 'highlight');
      Object.assign(this.box.style, {
        position: 'fixed',
        zIndex: '2147483647',
        pointerEvents: 'none',
        border: '3px solid #4cc2ff',
        borderRadius: '8px',
        boxShadow: '0 0 0 2px rgba(0,0,0,0.6), 0 0 18px 4px rgba(76,194,255,0.55)',
        display: 'none',
        boxSizing: 'border-box',
      });
      this.drawn = null; // last box drawn, viewport coords
      this.anim = null;
      this.loop = this.loop.bind(this);
    }

    attach() {
      // Append lazily: document.body may not exist at document_idle on some pages.
      const parent = document.fullscreenElement || document.documentElement;
      if (this.box.parentNode !== parent) parent.appendChild(this.box);
    }

    show(el) {
      // Slide from the old position to the new one. The slide is computed
      // as an offset from the *live* position of the new target, so if the
      // page smooth-scrolls at the same time the ring rides along with it
      // instead of heading for where the target used to be and correcting.
      if (el !== this.target && this.drawn && !this.hidden) {
        this.anim = { from: this.drawn, start: performance.now(), offset: null };
      } else if (this.hidden) {
        this.anim = null;
      }
      this.target = el;
      this.hidden = false;
      this.attach();
      if (!this.raf) this.raf = requestAnimationFrame(this.loop);
    }

    // Hide the ring (e.g. the user picked up the mouse) without forgetting
    // what is focused.
    hide() {
      this.hidden = true;
      this.drawn = null;
      this.box.style.display = 'none';
    }

    // A different colour while a <select> is being changed with up/down.
    setEditing(on) {
      this.box.style.borderColor = on ? '#ffd400' : '#4cc2ff';
    }

    clear() {
      this.target = null;
      this.hide();
    }

    loop() {
      this.raf = null;
      const el = this.target;
      if (!el || this.hidden || !el.isConnected) {
        this.box.style.display = 'none';
        return;
      }
      this.attach();
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      // A player that fills the screen doesn't need a ring around it.
      const fillsScreen = r.width >= vw * 0.9 && r.height >= vh * 0.9;
      if (fillsScreen || r.width === 0) {
        this.box.style.display = 'none';
        this.drawn = null;
        this.anim = null;
      } else {
        const target = {
          left: Math.max(0, r.left - PAD),
          top: Math.max(0, r.top - PAD),
          right: Math.min(vw, r.right + PAD),
          bottom: Math.min(vh, r.bottom + PAD),
        };
        let box = target;
        if (this.anim) {
          const a = this.anim;
          if (!a.offset) {
            a.offset = {};
            for (const k of EDGES) a.offset[k] = a.from[k] - target[k];
          }
          const t = Math.min(1, (performance.now() - a.start) / MOVE_MS);
          const remain = 1 - easeOut(t);
          box = {};
          for (const k of EDGES) box[k] = target[k] + a.offset[k] * remain;
          if (t >= 1) this.anim = null;
        }
        this.drawn = box;
        Object.assign(this.box.style, {
          display: 'block',
          left: box.left + 'px',
          top: box.top + 'px',
          width: box.right - box.left + 'px',
          height: box.bottom - box.top + 'px',
        });
      }
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  // An invisible full-page sheet that sits under the ring while you use the
  // controller. A browser can't move the real cursor, so wherever it was left
  // it would otherwise keep triggering hover popups (Netflix's card previews);
  // with the sheet on top, the page never sees the cursor. It also hides the
  // cursor. Any real mouse use (move, scroll, press) removes it at once.
  class HoverShield {
    constructor(onMouse) {
      this.el = document.createElement('div');
      this.el.setAttribute('data-videonav', 'shield');
      Object.assign(this.el.style, {
        position: 'fixed',
        inset: '0',
        zIndex: '2147483646',
        background: 'transparent',
        cursor: 'none',
      });
      const off = (e) => {
        if (e.type === 'mousemove' && !(e.movementX || e.movementY)) return;
        this.off();
        if (onMouse) onMouse();
      };
      for (const t of ['mousemove', 'wheel', 'pointerdown']) this.el.addEventListener(t, off, { passive: true });
      document.addEventListener('fullscreenchange', () => this.active && this.on());
    }

    on() {
      this.active = true;
      const parent = document.fullscreenElement || document.documentElement;
      if (this.el.parentNode !== parent) parent.appendChild(this.el);
    }

    off() {
      this.active = false;
      this.el.remove();
    }
  }

  VN.Highlight = Highlight;
  VN.HoverShield = HoverShield;
})(globalThis);
