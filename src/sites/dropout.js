// Dropout (dropout.tv) runs on Vimeo OTT. The video player is a cross-origin
// iframe served from embed.vhx.tv; the extension also runs inside that frame
// (see manifest all_frames) to control the <video> there.
//
// TODO: selectors here are generic best guesses. Tune them against the real
// logged-in pages (browse rows, series page, episode list, watch page).
(function (root) {
  'use strict';
  const VN = root.VideoNav;

  VN.registerSite({
    name: 'dropout',
    matches: (loc) => /(^|\.)dropout\.tv$/.test(loc.hostname) || loc.hostname === 'embed.vhx.tv',
    playerSelector: 'iframe[src*="vhx.tv"], video',
  });
})(globalThis);
