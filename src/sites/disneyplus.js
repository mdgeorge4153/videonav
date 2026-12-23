// Disney+ (www.disneyplus.com). Structure from rendered pages, Dec 2026
// (class names are hashed, so we key off data-testid):
//
//   [data-testid=hero-immersive-shelf]       hero carousel (auto-advances);
//     > [data-testid=hero-immersive-shelf-item][aria-hidden=false]  current
//   [data-testid=set-shelf]#SetShelf--<id>   one per row
//     > [data-testid=set-shelf-item][aria-hidden=false]  visible cards
//   [data-testid=arrow-left|arrow-right][aria-controls=<shelf id>]  paging
//   [data-testid=set-item-disabled]          loading placeholders
//                                            (aria-disabled, skipped)
//   [data-testid=dropdown-button]            season picker (listbox)
//   /play/<id>                               watch page:
//     disney-web-player > video.hive-video   the player
//     disney-web-player-ui                   fixed overlay of web components
//       (toggle-play-pause, quick-rewind, quick-fast-forward, skip-button,
//       ...) whose controls live in open shadow roots.
//
// The home page hero also contains a disney-web-player (background trailer),
// so it only counts as the player on /play/ pages. Play/pause/seek press the
// player's own buttons so its UI state stays in sync.
(function (root) {
  'use strict';
  const VN = root.VideoNav;

  const ITEM = '[data-testid="set-shelf-item"], [data-testid="hero-immersive-shelf-item"]';

  const EXCLUDE = [
    '[data-testid="arrow-left"]', // we page shelves ourselves
    '[data-testid="arrow-right"]',
    '[data-testid="hero-immersive-dot"]',
  ].join(', ');

  const onWatchPage = () => location.pathname.startsWith('/play/');

  // The clickable part of one of the player's web-component controls.
  function control(tag) {
    const host = VN.queryAllDeep(document, tag)[0];
    const r = host && host.shadowRoot;
    return r && (r.querySelector('[role="button"]') || r.querySelector('button'));
  }

  function press(tag, times = 1) {
    const c = control(tag);
    if (!c) return false;
    for (let i = 0; i < times; i++) c.click();
    return true;
  }

  function pageShelf(shelf, item, dir) {
    const id = shelf.id;
    const button = id && document.querySelector(`[aria-controls="${CSS.escape(id)}"][data-testid="arrow-${dir}"]`);
    if (!button || button.getAttribute('aria-disabled') === 'true') return Promise.resolve(null);
    const items = Array.from(shelf.children).filter((c) => c.matches(ITEM));
    const idx = items.indexOf(item);
    const isHero = item.matches('[data-testid="hero-immersive-shelf-item"]');
    let t = idx + (dir === 'right' ? 1 : -1);
    if (isHero) t = (t + items.length) % items.length; // the hero wraps around
    const target = items[t];
    if (!target) return Promise.resolve(null);
    button.click();
    return VN.waitForSettled(() => {
      if (target.getAttribute('aria-hidden') !== 'false') return null;
      const el = target.querySelector('a[href]:not([aria-disabled="true"]), button');
      return el && VN.isShown(el) ? el : null;
    });
  }

  VN.registerSite({
    name: 'disneyplus',
    matches: (loc) => /(^|\.)disneyplus\.com$/.test(loc.hostname),
    shadowDom: true,
    playerSelector: () => (onWatchPage() ? 'disney-web-player' : ''),
    filter: (el) => !el.matches(EXCLUDE),
    carousel(el) {
      const item = el.closest(ITEM);
      if (!item || !item.parentElement) return null;
      const shelf = item.parentElement;
      return { root: shelf, page: (dir) => pageShelf(shelf, item, dir) };
    },
    // The control overlay hides while idle; a mouse move over it wakes it.
    revealControls() {
      const ui = VN.queryAllDeep(document, 'disney-web-player-ui')[0] || document.body;
      const init = { bubbles: true, composed: true, clientX: innerWidth / 2, clientY: innerHeight / 2 };
      ui.dispatchEvent(new MouseEvent('mousemove', init));
      ui.dispatchEvent(new PointerEvent('pointermove', init));
    },
    skip() {
      const host = VN.queryAllDeep(document, 'skip-button').find((h) => VN.isShown(h));
      const b = host && host.shadowRoot && host.shadowRoot.querySelector('button');
      if (!b) return false;
      b.click();
      return true;
    },
    controls: {
      playPause: () => press('toggle-play-pause'),
      // The player's own buttons skip 10s each.
      seek: (video, delta) => press(delta < 0 ? 'quick-rewind' : 'quick-fast-forward', Math.max(1, Math.round(Math.abs(delta) / 10))),
    },
  });
})(globalThis);
