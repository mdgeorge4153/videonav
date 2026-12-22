// Runs in Netflix's own page context (manifest "world": "MAIN"), where the
// site's player API lives. Setting <video>.currentTime directly makes
// Netflix's player error out (M7375), so seeking has to go through this API.
// The isolated-world adapter (netflix.js) sends commands via postMessage.
(function () {
  'use strict';
  const TAG = 'videonav-netflix';

  function player() {
    try {
      const vp = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
      const ids = vp.getAllPlayerSessionIds();
      // There's normally one session; prefer a "watch" one if several.
      const id = ids.find((s) => s.startsWith('watch')) || ids[0];
      return id ? vp.getVideoPlayerBySessionId(id) : null;
    } catch (e) {
      return null;
    }
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d[TAG] !== 'cmd') return;
    const p = player();
    if (!p) return;
    if (d.cmd === 'playPause') {
      if (p.isPaused()) p.play();
      else p.pause();
    } else if (d.cmd === 'seek' && typeof d.arg === 'number') {
      const t = p.getCurrentTime() + d.arg * 1000; // API works in ms
      p.seek(Math.max(0, Math.min(p.getDuration(), t)));
    }
  });
})();
