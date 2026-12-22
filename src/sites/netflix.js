// Netflix (www.netflix.com).
//
// Player: an in-page <video> under /watch/<id>. Play/pause/seek go through
// Netflix's player API via netflix-page.js (runs in the page's own world).
//
// TODO: browse rows (transform-based sliders with .handle arrows), the title
// preview modal, episode list + season picker, profile picker, search.
// Needs rendered samples.
(function (root) {
  'use strict';
  const VN = root.VideoNav;
  const TAG = 'videonav-netflix';

  const send = (cmd, arg) => window.postMessage({ [TAG]: 'cmd', cmd, arg }, window.location.origin);

  VN.registerSite({
    name: 'netflix',
    matches: (loc) => /(^|\.)netflix\.com$/.test(loc.hostname),
    playerSelector: 'video',
    controls: {
      playPause: () => send('playPause'),
      seek: (video, delta) => send('seek', delta),
    },
  });
})(globalThis);
