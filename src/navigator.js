// DOM side of spatial navigation: collects candidates, moves focus, activates.
(function (root) {
  'use strict';
  const VN = (root.VideoNav = root.VideoNav || {});
  const { spatial } = VN;

  function isShown(el) {
    if (el.closest('[aria-hidden="true"], [inert], [data-videonav]')) return false;
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2;
  }

  function rectOf(el) {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }

  function fire(el, type, Ctor, init) {
    el.dispatchEvent(new Ctor(type, Object.assign({ bubbles: true, cancelable: true, composed: true }, init)));
  }

  function pointAt(el) {
    const r = el.getBoundingClientRect();
    return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, view: window };
  }

  class Navigator {
    constructor(adapter, highlight) {
      this.adapter = adapter;
      this.highlight = highlight;
      this.current = null;
    }

    isPlayer(el) {
      return !!el && !!this.adapter.playerSelector && el.matches(this.adapter.playerSelector);
    }

    candidates() {
      const a = this.adapter;
      const scope = (a.modalRoot && a.modalRoot()) || document;
      const sel = a.playerSelector ? a.selector + ', ' + a.playerSelector : a.selector;
      let els = Array.from(scope.querySelectorAll(sel)).filter(isShown);
      if (a.filter) els = els.filter((el) => a.filter(el));
      const items = els.map((el) => ({ el, rect: rectOf(el) }));
      return spatial.dedupeNested(items, (outer, inner) => outer.el !== inner.el && outer.el.contains(inner.el));
    }

    // Is `current` still something we can navigate from?
    currentValid(items) {
      const c = this.current;
      return !!c && c.isConnected && items.some((i) => i.el === c);
    }

    ensureFocus() {
      const items = this.candidates();
      if (this.currentValid(items)) {
        this.highlight.show(this.current);
        return this.current;
      }
      const player = items.find((i) => this.isPlayer(i.el));
      const start =
        player ||
        spatial.findInitial(items, { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
      if (start) this.focus(start.el);
      return start ? start.el : null;
    }

    move(dir) {
      const items = this.candidates();
      if (!this.currentValid(items)) {
        // First press (or the focused thing vanished): just show where we are.
        this.ensureFocus();
        return;
      }
      if (this.highlight.hidden) {
        // Returning from mouse use: re-show the ring before moving.
        this.highlight.show(this.current);
        return;
      }
      const cur = this.current;
      const others = items.filter((i) => i.el !== cur && !i.el.contains(cur) && !cur.contains(i.el));
      const best = spatial.findBest(rectOf(cur), others, dir);
      if (best) {
        this.focus(best.el);
      } else if (dir === 'up' || dir === 'down') {
        // Nothing further that way on screen: scroll to reveal more content.
        window.scrollBy({ top: (dir === 'down' ? 1 : -1) * window.innerHeight * 0.6, behavior: 'smooth' });
      }
    }

    focus(el) {
      const prev = this.current;
      if (prev && prev !== el && this.adapter.hoverOnFocus && prev.isConnected) {
        fire(prev, 'pointerout', PointerEvent, pointAt(prev));
        fire(prev, 'mouseout', MouseEvent, pointAt(prev));
        fire(prev, 'mouseleave', MouseEvent, Object.assign(pointAt(prev), { bubbles: false }));
      }
      this.current = el;
      if (typeof el.focus === 'function' && el.tagName !== 'IFRAME') {
        el.focus({ preventScroll: true });
      }
      // If el can't take focus (e.g. a <video>), make sure we don't leave the
      // caret in a text field, where it would swallow Enter and letter keys.
      const active = document.activeElement;
      if (active && active !== el && VN.isEditable(active)) active.blur();
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      if (this.adapter.hoverOnFocus) {
        fire(el, 'pointerover', PointerEvent, pointAt(el));
        fire(el, 'mouseover', MouseEvent, pointAt(el));
        fire(el, 'mouseenter', MouseEvent, Object.assign(pointAt(el), { bubbles: false }));
      }
      this.highlight.show(el);
    }

    activate() {
      const el = this.current;
      if (!el || !el.isConnected) return false;
      if (VN.isEditable(el)) {
        el.focus();
        return true;
      }
      // Some sites listen for pointer/mouse down rather than click.
      const p = pointAt(el);
      fire(el, 'pointerdown', PointerEvent, p);
      fire(el, 'mousedown', MouseEvent, p);
      fire(el, 'pointerup', PointerEvent, p);
      fire(el, 'mouseup', MouseEvent, p);
      el.click();
      return true;
    }
  }

  VN.Navigator = Navigator;
})(globalThis);
