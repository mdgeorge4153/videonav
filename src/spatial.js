// Pure geometry for spatial navigation. No DOM access here, so it can be
// unit-tested under node. Rects are plain {left, top, right, bottom} objects.
(function (root) {
  'use strict';

  // How much we penalise sideways misalignment relative to distance travelled.
  // Higher = stronger preference for staying in the same row/column.
  const ORTH_WEIGHT = 2;
  // Small tie-breaker on centre alignment, so that among equally-scored
  // candidates we pick the one most directly in line.
  const CENTER_WEIGHT = 0.05;
  // Flat penalty for candidates that don't overlap the current element at all
  // on the cross axis, so the next card in the same row beats a nearer card
  // diagonally in the next row. In px-equivalents.
  const MISALIGNED_PENALTY = 1000;

  function center(r) {
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  }

  // Gap between two 1-D ranges; 0 if they overlap.
  function rangeGap(a0, a1, b0, b1) {
    if (b0 > a1) return b0 - a1;
    if (a0 > b1) return a0 - b1;
    return 0;
  }

  // Score moving from `from` to `to` in direction `dir`. Lower is better.
  // Returns null if `to` is not in that direction at all.
  //
  // A candidate counts as being "to the right" only if its left edge is past
  // the centre of the current element; this stops a card in the next row that
  // is merely offset a little to the right from stealing a "right" press.
  function score(from, to, dir) {
    const fc = center(from);
    const tc = center(to);
    let primary, orth, centerOff;
    switch (dir) {
      case 'right':
        if (to.left < fc.x || tc.x <= fc.x) return null;
        primary = Math.max(0, to.left - from.right);
        orth = rangeGap(from.top, from.bottom, to.top, to.bottom);
        centerOff = Math.abs(tc.y - fc.y);
        break;
      case 'left':
        if (to.right > fc.x || tc.x >= fc.x) return null;
        primary = Math.max(0, from.left - to.right);
        orth = rangeGap(from.top, from.bottom, to.top, to.bottom);
        centerOff = Math.abs(tc.y - fc.y);
        break;
      case 'down':
        if (to.top < fc.y || tc.y <= fc.y) return null;
        primary = Math.max(0, to.top - from.bottom);
        orth = rangeGap(from.left, from.right, to.left, to.right);
        centerOff = Math.abs(tc.x - fc.x);
        break;
      case 'up':
        if (to.bottom > fc.y || tc.y >= fc.y) return null;
        primary = Math.max(0, from.top - to.bottom);
        orth = rangeGap(from.left, from.right, to.left, to.right);
        centerOff = Math.abs(tc.x - fc.x);
        break;
      default:
        throw new Error('bad direction: ' + dir);
    }
    // Left/right never leave the current "line": jumping diagonally into the
    // next row on a sideways press is disorienting on a TV-style UI. Up/down
    // may land on something offset (rows rarely line up with the header).
    if ((dir === 'left' || dir === 'right') && orth > 0) return null;
    return (orth > 0 ? MISALIGNED_PENALTY : 0) + primary + ORTH_WEIGHT * orth + CENTER_WEIGHT * centerOff;
  }

  // items: [{rect, ...}]. Returns the best item in `dir`, or null.
  function findBest(fromRect, items, dir) {
    let best = null;
    let bestScore = Infinity;
    for (const item of items) {
      const s = score(fromRect, item.rect, dir);
      if (s !== null && s < bestScore) {
        best = item;
        bestScore = s;
      }
    }
    return best;
  }

  // Pick a starting item when nothing is focused: the first one in reading
  // order that is inside the viewport, else the first one overall.
  function findInitial(items, viewport) {
    const inView = items.filter(
      (i) =>
        i.rect.bottom > viewport.top &&
        i.rect.top < viewport.bottom &&
        i.rect.right > viewport.left &&
        i.rect.left < viewport.right
    );
    const pool = inView.length ? inView : items;
    let best = null;
    for (const item of pool) {
      if (
        !best ||
        item.rect.top < best.rect.top - 4 ||
        (Math.abs(item.rect.top - best.rect.top) <= 4 && item.rect.left < best.rect.left)
      ) {
        best = item;
      }
    }
    return best;
  }

  // The item whose centre is nearest to point {x, y}. Used to recover when
  // the focused element disappears (re-render, carousel paging).
  function findNearest(point, items) {
    let best = null;
    let bestD = Infinity;
    for (const item of items) {
      const c = center(item.rect);
      const d = Math.hypot(c.x - point.x, c.y - point.y);
      if (d < bestD) {
        best = item;
        bestD = d;
      }
    }
    return best;
  }

  function area(r) {
    return Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  }

  // Sites often nest clickable things (an <a> card wrapping a <button> that
  // covers it). When an inner item covers most of its outer item, keep only
  // the outer one so a single card is a single stop.
  // isAncestor(a, b) => true if item a contains item b.
  function dedupeNested(items, isAncestor, ratio = 0.7) {
    return items.filter((inner) => {
      for (const outer of items) {
        if (outer === inner || !isAncestor(outer, inner)) continue;
        const oa = area(outer.rect);
        if (oa > 0 && area(inner.rect) / oa >= ratio) return false;
      }
      return true;
    });
  }

  const api = { score, findBest, findInitial, findNearest, dedupeNested };
  root.VideoNav = root.VideoNav || {};
  root.VideoNav.spatial = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
