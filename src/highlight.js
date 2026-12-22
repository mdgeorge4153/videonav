// A fixed-position ring drawn over the focused element. We use an overlay
// rather than styling the element itself because streaming sites clip cards
// with overflow:hidden and override outline styles.
(function (root) {
  'use strict';
  const VN = (root.VideoNav = root.VideoNav || {});

  const PAD = 4;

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
        transition: 'left 90ms ease-out, top 90ms ease-out, width 90ms ease-out, height 90ms ease-out',
        display: 'none',
        boxSizing: 'border-box',
      });
      this.loop = this.loop.bind(this);
    }

    attach() {
      // Append lazily: document.body may not exist at document_idle on some pages.
      const parent = document.fullscreenElement || document.documentElement;
      if (this.box.parentNode !== parent) parent.appendChild(this.box);
    }

    show(el) {
      this.target = el;
      this.hidden = false;
      this.attach();
      if (!this.raf) this.raf = requestAnimationFrame(this.loop);
    }

    // Hide the ring (e.g. the user picked up the mouse) without forgetting
    // what is focused.
    hide() {
      this.hidden = true;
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
      } else {
        const left = Math.max(0, r.left - PAD);
        const top = Math.max(0, r.top - PAD);
        Object.assign(this.box.style, {
          display: 'block',
          left: left + 'px',
          top: top + 'px',
          width: Math.min(vw, r.right + PAD) - left + 'px',
          height: Math.min(vh, r.bottom + PAD) - top + 'px',
        });
      }
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  VN.Highlight = Highlight;
})(globalThis);
