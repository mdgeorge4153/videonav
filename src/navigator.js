// DOM side of spatial navigation: collects candidates, moves focus, activates.
(function (root) {
  'use strict';
  const VN = (root.VideoNav = root.VideoNav || {});
  const { spatial } = VN;

  // Parent in the flattened tree: steps out of a shadow root to its host.
  function composedParent(el) {
    if (el.parentElement) return el.parentElement;
    const root = el.getRootNode && el.getRootNode();
    return root && root.host ? root.host : null;
  }

  // el.closest() that also looks past shadow-root boundaries.
  function closestComposed(el, sel) {
    for (let e = el; e; e = composedParent(e)) if (e.matches(sel)) return e;
    return null;
  }

  // querySelectorAll that also searches open shadow roots (web components).
  function queryAllDeep(root, sel) {
    const out = Array.from(root.querySelectorAll(sel));
    (function walk(r) {
      for (const el of r.querySelectorAll('*')) {
        if (el.shadowRoot) {
          out.push(...el.shadowRoot.querySelectorAll(sel));
          walk(el.shadowRoot);
        }
      }
    })(root);
    return out;
  }
  const queryAllShallow = (root, sel) => Array.from(root.querySelectorAll(sel));
  // Switched to queryAllDeep for adapters that set shadowDom: true.
  VN.queryAll = queryAllShallow;

  // Fraction of el's area not clipped away by overflow:hidden/clip ancestors.
  // JS carousels (Netflix, Slick) keep off-screen cards in the DOM, laid out
  // beyond a clipping box; they must not count as navigable. Scrollable
  // (auto/scroll) ancestors don't count: reveal() can scroll to those items.
  // `cache` maps ancestor -> clip info, shared across one candidates() pass.
  const MIN_VISIBLE_FRACTION = 0.6;
  function unclippedFraction(el, r, cache) {
    let left = r.left;
    let top = r.top;
    let right = r.right;
    let bottom = r.bottom;
    for (let p = composedParent(el); p && p !== document.body && p !== document.documentElement; p = composedParent(p)) {
      let c = cache.get(p);
      if (c === undefined) {
        const cs = getComputedStyle(p);
        const clipX = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
        const clipY = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
        c = { clipX, clipY, rect: clipX || clipY ? p.getBoundingClientRect() : null, fixed: cs.position === 'fixed' };
        cache.set(p, c);
      }
      if (c.clipX) {
        left = Math.max(left, c.rect.left);
        right = Math.min(right, c.rect.right);
      }
      if (c.clipY) {
        top = Math.max(top, c.rect.top);
        bottom = Math.min(bottom, c.rect.bottom);
      }
      if (right <= left || bottom <= top) return 0;
      if (c.fixed) break; // ancestors of a fixed box don't clip it
    }
    return ((right - left) * (bottom - top)) / (r.width * r.height);
  }

  function isShown(el, cache = new Map()) {
    if (closestComposed(el, '[aria-hidden="true"], [inert], [data-videonav], [aria-disabled="true"]')) return false;
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
      return false;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    return unclippedFraction(el, r, cache) >= MIN_VISIBLE_FRACTION;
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

  // Bring el into view. Unlike el.scrollIntoView(), this never scrolls
  // overflow:hidden containers: JS carousels (Slick etc.) clip with
  // overflow:hidden and position slides with transforms, and scrolling their
  // clip container sideways leaves the row permanently misaligned.
  function reveal(el) {
    const MARGIN = 16;
    let pinned = false; // inside a fixed/sticky header: don't scroll the page
    const r = el.getBoundingClientRect();
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.position === 'fixed' || cs.position === 'sticky') pinned = true;
      const scrollX = (cs.overflowX === 'auto' || cs.overflowX === 'scroll') && p.scrollWidth > p.clientWidth;
      const scrollY = (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && p.scrollHeight > p.clientHeight;
      if (!scrollX && !scrollY) continue;
      const pr = p.getBoundingClientRect();
      let dx = 0;
      let dy = 0;
      if (scrollX) {
        if (r.left < pr.left) dx = r.left - pr.left - MARGIN;
        else if (r.right > pr.right) dx = r.right - pr.right + MARGIN;
      }
      if (scrollY) {
        if (r.top < pr.top) dy = r.top - pr.top - MARGIN;
        else if (r.bottom > pr.bottom) dy = r.bottom - pr.bottom + MARGIN;
      }
      if (dx || dy) p.scrollBy({ left: dx, top: dy, behavior: 'smooth' });
    }
    if (pinned) return;
    // Keep the focused row vertically centred, TV-style.
    const vh = window.innerHeight;
    const dy = r.height >= vh ? r.top - MARGIN : r.top + r.height / 2 - vh / 2;
    if (Math.abs(dy) > 4) window.scrollBy({ top: dy, behavior: 'smooth' });
  }

  // Poll until fn() returns something truthy, or give up after `timeout` ms.
  function waitFor(fn, timeout = 1500, interval = 50) {
    return new Promise((resolve) => {
      const start = performance.now();
      const tick = () => {
        const v = fn();
        if (v) resolve(v);
        else if (performance.now() - start >= timeout) resolve(null);
        else setTimeout(tick, interval);
      };
      tick();
    });
  }

  // Like waitFor, but fn's element must also have stopped moving (same
  // position on two consecutive polls): carousels report the new slides
  // before their slide animation has finished.
  function waitForSettled(fn, timeout = 2000) {
    let lastEl = null;
    let lastKey = null;
    return waitFor(() => {
      const el = fn();
      if (!el) {
        lastEl = null;
        return null;
      }
      const r = el.getBoundingClientRect();
      const key = r.left + ',' + r.top;
      const settled = el === lastEl && key === lastKey;
      lastEl = el;
      lastKey = key;
      return settled ? el : null;
    }, timeout);
  }

  class Navigator {
    constructor(adapter, highlight) {
      this.adapter = adapter;
      this.highlight = highlight;
      this.current = null;
    }

    // playerSelector may be a function, for sites where the same element is
    // a real player on some pages and a background trailer on others.
    playerSelector() {
      const p = this.adapter.playerSelector;
      return (typeof p === 'function' ? p() : p) || '';
    }

    isPlayer(el) {
      const sel = this.playerSelector();
      return !!el && !!sel && el.matches(sel);
    }

    candidates() {
      const a = this.adapter;
      const scope = (a.modalRoot && a.modalRoot()) || document;
      const playerSel = this.playerSelector();
      const sel = playerSel ? a.selector + ', ' + playerSel : a.selector;
      const clipCache = new Map();
      let els = VN.queryAll(scope, sel).filter((el) => isShown(el, clipCache));
      // Drop containers that are only focusable via tabindex (tab strips,
      // list wrappers doing roving focus) when they hold real controls.
      const strong = VN.STRONG_SELECTOR;
      els = els.filter(
        (el) => el.matches(strong) || this.isPlayer(el) || !els.some((o) => o !== el && el.contains(o))
      );
      // A label is a stop only if its control isn't one already (styled
      // checkboxes): otherwise label + input would be two stops.
      const shown = new Set(els);
      els = els.filter((el) => el.tagName !== 'LABEL' || !el.control || !shown.has(el.control));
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
      // Mid-page the old card is already hidden; the new one is coming.
      if (this.paging) return this.current;
      const items = this.candidates();
      if (this.currentValid(items)) {
        this.highlight.show(this.current);
        return this.current;
      }
      // In a modal with a search box, start in the box.
      const modal = this.adapter.modalRoot && this.adapter.modalRoot();
      const field =
        modal && items.find((i) => i.el.matches('input[type="search"], input[placeholder*="search" i]'));
      // If what we had focused vanished, pick whatever is now nearest to
      // where it was, rather than starting over from the top of the page.
      let nearest = null;
      if (this.lastPos && !field) {
        const p = { x: this.lastPos.x - window.scrollX, y: this.lastPos.y - window.scrollY };
        nearest = spatial.findNearest(p, items.filter((i) => !modal || modal.contains(i.el)));
      }
      const player = items.find((i) => this.isPlayer(i.el));
      const start =
        field ||
        nearest ||
        player ||
        spatial.findInitial(items, { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
      if (start) this.focus(start.el);
      return start ? start.el : null;
    }

    move(dir) {
      if (this.paging) {
        // Apply it once the carousel has finished turning (keeps fast or
        // held presses from being lost, and from acting on a stale page).
        this.pendingDir = dir;
        return;
      }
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

      // Inside a carousel, left/right stay in it; at its edge, page it.
      const carousel = (dir === 'left' || dir === 'right') && this.adapter.carousel && this.adapter.carousel(cur);
      if (carousel) {
        const inside = others.filter((i) => carousel.root.contains(i.el));
        const next = spatial.findBest(rectOf(cur), inside, dir);
        if (next) this.focus(next.el);
        else this.pageCarousel(carousel, dir);
        return;
      }

      const best = spatial.findBest(rectOf(cur), others, dir);
      if (best) {
        this.focus(best.el);
      } else if (this.isPlayer(cur) && this.adapter.revealControls && !this.revealing) {
        // Player controls are hidden while idle; wake them, then try again.
        this.revealing = true;
        this.adapter.revealControls(cur);
        setTimeout(() => {
          this.move(dir);
          this.revealing = false;
        }, 250);
      } else if (dir === 'up' || dir === 'down') {
        // Nothing further that way on screen: scroll to reveal more content.
        window.scrollBy({ top: (dir === 'down' ? 1 : -1) * window.innerHeight * 0.6, behavior: 'smooth' });
      }
    }

    async pageCarousel(carousel, dir) {
      if (this.paging) return;
      this.paging = true;
      try {
        const el = await carousel.page(dir);
        if (el) this.focus(el);
      } finally {
        this.paging = false;
      }
      const pending = this.pendingDir;
      this.pendingDir = null;
      if (pending) this.move(pending);
    }

    focus(el) {
      const prev = this.current;
      if (prev && prev !== el && this.adapter.hoverOnFocus && prev.isConnected) {
        fire(prev, 'pointerout', PointerEvent, pointAt(prev));
        fire(prev, 'mouseout', MouseEvent, pointAt(prev));
        fire(prev, 'mouseleave', MouseEvent, Object.assign(pointAt(prev), { bubbles: false }));
      }
      this.current = el;
      const r = el.getBoundingClientRect();
      this.lastPos = { x: r.left + r.width / 2 + window.scrollX, y: r.top + r.height / 2 + window.scrollY };
      if (typeof el.focus === 'function' && el.tagName !== 'IFRAME') {
        el.focus({ preventScroll: true });
      }
      // If el can't take focus (e.g. a <video>), make sure we don't leave the
      // caret in a text field, where it would swallow Enter and letter keys.
      const active = document.activeElement;
      if (active && active !== el && VN.isEditable(active)) active.blur();
      reveal(el);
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
      if (el.tagName === 'SELECT') {
        this.beginEdit(el);
        return true;
      }
      // In a kiosk-mode browser a new tab is a dead end: open in place instead.
      if (el.tagName === 'A' && el.target === '_blank' && el.href && !el.href.startsWith('javascript:')) {
        location.href = el.href;
        return true;
      }
      // Some sites listen for pointer/mouse down rather than click.
      const p = pointAt(el);
      fire(el, 'pointerdown', PointerEvent, p);
      fire(el, 'mousedown', MouseEvent, p);
      fire(el, 'pointerup', PointerEvent, p);
      fire(el, 'mouseup', MouseEvent, p);
      el.click();
      // If that opened a dialog or replaced the content (single-page app
      // navigation), move the ring to the new content without waiting for
      // the next key press.
      setTimeout(() => {
        if (this.current === el && !this.currentValid(this.candidates())) this.ensureFocus();
      }, 400);
      return true;
    }

    // Native <select> popups can't be opened without a real click, so we
    // change the value in place instead.
    beginEdit(el) {
      this.editing = { el, original: el.selectedIndex };
      this.highlight.setEditing(true);
    }

    stepEdit(delta) {
      const el = this.editing.el;
      let i = el.selectedIndex;
      do {
        i += delta;
      } while (i >= 0 && i < el.options.length && el.options[i].disabled);
      if (i >= 0 && i < el.options.length) el.selectedIndex = i;
    }

    endEdit(commit) {
      const { el, original } = this.editing;
      this.editing = null;
      this.highlight.setEditing(false);
      if (!commit) {
        el.selectedIndex = original;
      } else if (el.selectedIndex !== original) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  }

  VN.Navigator = Navigator;
  VN.waitFor = waitFor;
  VN.waitForSettled = waitForSettled;
  VN.isShown = isShown;
  VN.queryAllDeep = queryAllDeep;
  VN.closestComposed = closestComposed;
})(globalThis);
