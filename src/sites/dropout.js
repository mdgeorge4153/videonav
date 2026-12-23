// Dropout (watch.dropout.tv) runs on Vimeo OTT. The video player is a
// cross-origin iframe served from embed.vhx.tv; the extension also runs inside
// that frame (see manifest all_frames) to control the <video> there.
//
// Browse page structure (from a rendered page, Dec 2026):
//   .carousel                    hero banner; one visible .slide at a time
//     .slide .slide-button       "Watch now" / "Trailer" / "My list"
//     .carousel-arrow--left/right, .coin (dots)
//   .browse-row                  one per row, lazy-loaded as you scroll
//     .horizontal-row-header a   row title (dup of "View all")
//     .view-more-link            "View all"
//     .slick-slider              react-slick carousel
//       .slick-prev / .slick-next
//       .slick-slide[aria-hidden=false]   visible slides (others hidden/cloned)
//         .slick-slide__card-wrapper[data-index=N]  N = logical item index
//           .browse-item-card a[href]               the card link
//
// Series page: .collection-item cards each have an image link
// (.browse-item-link) and a title link to the same video; season picker is
// a native <select.js-switch-season>. Share opens a Foundation .reveal-modal.
// Watch page: section#watch-player > iframe#watch-embed (embed.vhx.tv).
// Search: .Search-module__overlay toggles __show/__hide.
//
// TODO: search results, the player's own UI inside the iframe.
(function (root) {
  'use strict';
  const VN = root.VideoNav;

  const EXCLUDE = [
    '.slick-arrow', // we page carousels ourselves when you move past the edge
    '.carousel-arrow',
    '.coin', // hero dots
    '#show-menu', // mobile menu checkbox
    '.horizontal-row-header:not(.view-more-container) a', // row title; "View all" is kept
    // Series page: title link duplicates the thumbnail link right above it.
    '.browse-item-card:has(.browse-item-link) .browse-item-title a',
    // Sticky mini-player open/close controls.
    '[data-sticky-player-close], [data-sticky-player-open]',
  ].join(', ');

  function isOwnSite(url) {
    try {
      return /(^|\.)dropout\.tv$/.test(new URL(url, location.href).hostname);
    } catch (e) {
      return false;
    }
  }

  // During the hero transition both the old and new slide are display:block,
  // stacked by z-index. Only the top one is really visible.
  function isTopHeroSlide(slide) {
    const z = (s) => Number(s.style.zIndex) || 0;
    const siblings = Array.from(slide.parentElement.children).filter((s) => s.style.display !== 'none');
    return siblings.every((s) => z(s) <= z(slide));
  }

  function filter(el) {
    if (el.matches(EXCLUDE)) return false;
    // The hero's full-width background image link would swallow up/down moves.
    if (el.querySelector('img.slide-bg-img')) return false;
    // Store / gift / etc. open other sites in new tabs: a dead end in kiosk mode.
    if (el.tagName === 'A' && el.href && !el.getAttribute('href').startsWith('#') && !isOwnSite(el.href)) {
      return false;
    }
    const slide = el.closest('.carousel .slide');
    if (slide && !isTopHeroSlide(slide)) return false;
    return true;
  }

  function pageSlick(slider, el, dir) {
    const wrapper = el.closest('.slick-slide__card-wrapper');
    const arrow = slider.querySelector(dir === 'right' ? '.slick-next' : '.slick-prev');
    if (!wrapper || !arrow || arrow.classList.contains('slick-disabled')) return Promise.resolve(null);
    const list = slider.querySelector('.slick-list');
    const n = slider.querySelectorAll('.slick-slide:not(.slick-cloned)').length;
    const target = (Number(wrapper.dataset.index) + (dir === 'right' ? 1 : -1) + n) % n;
    if (list) list.scrollLeft = 0; // undo any stray scroll of the clip box
    arrow.click();
    // react-slick marks the new slides active as soon as the animation
    // *starts*, so also wait until the card has actually slid into the
    // visible area before focusing it.
    return VN.waitForSettled(() => {
      const a = slider.querySelector(
        `.slick-slide[aria-hidden="false"] .slick-slide__card-wrapper[data-index="${target}"] a[href]`
      );
      if (!a || !list) return a;
      const r = a.getBoundingClientRect();
      const lr = list.getBoundingClientRect();
      return r.left >= lr.left - 2 && r.right <= lr.right + 2 ? a : null;
    });
  }

  function pageHero(carousel, dir) {
    const arrow = carousel.querySelector(dir === 'right' ? '.carousel-arrow--right' : '.carousel-arrow--left');
    if (!arrow) return Promise.resolve(null);
    const topSlide = () =>
      Array.from(carousel.querySelectorAll('.slide')).find(
        (s) => s.style.display !== 'none' && isTopHeroSlide(s)
      );
    const before = topSlide();
    arrow.click();
    return VN.waitFor(() => {
      const s = topSlide();
      return s && s !== before ? s.querySelector('.slide-button') : null;
    });
  }

  VN.registerSite({
    name: 'dropout',
    matches: (loc) => /(^|\.)dropout\.tv$/.test(loc.hostname) || loc.hostname === 'embed.vhx.tv',
    playerSelector: 'iframe[src*="vhx.tv"], video',
    filter,
    carousel(el) {
      const slider = el.closest('.slick-slider');
      if (slider) return { root: slider, page: (dir) => pageSlick(slider, el, dir) };
      const hero = el.closest('.carousel');
      if (hero) return { root: hero, page: (dir) => pageHero(hero, dir) };
      return null;
    },
    modalRoot() {
      const shown = (el) =>
        el && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && el.getBoundingClientRect().height > 0;
      const search = document.querySelector('.Search-module__overlay.Search-module__show');
      if (shown(search)) return search;
      const reveal = Array.from(document.querySelectorAll('.reveal-modal')).find(shown);
      if (reveal) return reveal;
      return VN.genericAdapter.modalRoot();
    },
    closeSelector: VN.genericAdapter.closeSelector + ', .Search-module__close-button, .close-reveal-modal',
  });
})(globalThis);
