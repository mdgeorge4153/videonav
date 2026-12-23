// Netflix (www.netflix.com). Structure from rendered pages, Dec 2026
// ("hawkins" UI; class names are hashed, so we key off data-uia):
//
//   nav[data-uia=navigation]                 header links + search
//   section[data-uia=billboard]              hero, with a background trailer
//                                            <video> (NOT the player)
//   section.carousel-row                     one per row
//     [data-uia=carousel-scroller]           clip box; paged with
//       [data-uia=carousel-hawkins-left-button / -right-button]
//       [data-virtual-slot=N] a[data-uia=standard-card]   cards; the track
//                                            is moved with a CSS transform
//   [role=dialog][data-uia^=modal-motion-container]  title details popup
//     [data-uia=previewModal-closebtn]       close
//     [data-uia=dropdown-toggle]             season picker (custom menu)
//     [data-uia=titleCard--container]        episode / similar title tiles
//   [data-uia=player]                        watch-page player (/watch/<id>)
//     [data-uia=player-skip-intro]           "Skip Intro" (and similar)
//
// Play/pause/seek go through Netflix's player API via netflix-page.js,
// because setting <video>.currentTime directly makes the player error out.
(function (root) {
  'use strict';
  const VN = root.VideoNav;
  const TAG = 'videonav-netflix';

  const send = (cmd, arg) => window.postMessage({ [TAG]: 'cmd', cmd, arg }, window.location.origin);

  const EXCLUDE = [
    '[data-uia="carousel-hawkins-left-button"]', // we page rows ourselves
    '[data-uia="carousel-hawkins-right-button"]',
    '[data-uia="billboard-controls"] button', // trailer mute toggle
  ].join(', ');

  const SKIP = [
    '[data-uia^="player-skip"]', // skip intro / recap / credits
    '[data-uia^="next-episode-seamless-button"]',
  ].join(', ');

  function slotOf(el) {
    const slot = el.closest('[data-virtual-slot]');
    return slot ? Number(slot.dataset.virtualSlot) : NaN;
  }

  function pageRow(scroller, el, dir) {
    const button = scroller.querySelector(
      dir === 'right' ? '[data-uia="carousel-hawkins-right-button"]' : '[data-uia="carousel-hawkins-left-button"]'
    );
    const slot = slotOf(el);
    if (!button || button.disabled || Number.isNaN(slot)) return Promise.resolve(null);
    const target = slot + (dir === 'right' ? 1 : -1);
    button.click();
    return VN.waitForSettled(() => {
      const card = scroller.querySelector(`[data-virtual-slot="${target}"] a[href]`);
      return card && VN.isShown(card) ? card : null;
    });
  }

  VN.registerSite({
    name: 'netflix',
    matches: (loc) => /(^|\.)netflix\.com$/.test(loc.hostname),
    // Only the real player; the billboard's trailer is also a <video>.
    playerSelector: '[data-uia="player"]',
    filter: (el) => !el.matches(EXCLUDE),
    carousel(el) {
      const scroller = el.closest('[data-uia="carousel-scroller"]');
      return scroller ? { root: scroller, page: (dir) => pageRow(scroller, el, dir) } : null;
    },
    // Netflix hides the player controls while idle; a mouse move wakes them.
    revealControls(player) {
      const r = player.getBoundingClientRect();
      const init = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      player.dispatchEvent(new MouseEvent('mousemove', init));
      player.dispatchEvent(new PointerEvent('pointermove', init));
    },
    skip() {
      const button = Array.from(document.querySelectorAll(SKIP)).find((b) => VN.isShown(b));
      if (!button) return false;
      button.click();
      return true;
    },
    controls: {
      playPause: () => send('playPause'),
      seek: (video, delta) => send('seek', delta),
    },
  });
})(globalThis);
