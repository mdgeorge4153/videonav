// Video player control, including players that live in a cross-origin iframe
// (Dropout's player is served from embed.vhx.tv). The top frame owns
// navigation; frames containing a video run a small agent that obeys
// commands posted from the parent and forwards key presses back up to it.
(function (root) {
  'use strict';
  const VN = (root.VideoNav = root.VideoNav || {});

  const TAG = 'videonav';

  function largestVideo(doc = document) {
    let best = null;
    let bestArea = 0;
    for (const v of doc.querySelectorAll('video')) {
      const r = v.getBoundingClientRect();
      const a = r.width * r.height;
      if (a > bestArea) {
        best = v;
        bestArea = a;
      }
    }
    return best;
  }

  const defaultControls = {
    playPause(video) {
      if (video.paused) {
        const p = video.play();
        if (p && p.catch) p.catch(() => {});
      } else {
        video.pause();
      }
    },
    seek(video, delta) {
      if (!Number.isFinite(video.duration)) return;
      video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + delta));
    },
  };

  function runCommand(adapter, video, cmd, arg) {
    const controls = Object.assign({}, defaultControls, adapter && adapter.controls);
    if (cmd === 'playPause') controls.playPause(video);
    else if (cmd === 'seek') controls.seek(video, arg);
  }

  // Called in the top frame. `el` is whatever the adapter's playerSelector
  // matched: a <video>, a container holding one, or an <iframe>.
  // Returns true if a command was dispatched.
  function command(adapter, el, cmd, arg) {
    if (el.tagName === 'IFRAME') {
      if (!el.contentWindow) return false;
      el.contentWindow.postMessage({ [TAG]: 'cmd', cmd, arg }, '*');
      return true;
    }
    const video = el.tagName === 'VIDEO' ? el : largestVideo(el);
    if (!video) return false;
    runCommand(adapter, video, cmd, arg);
    return true;
  }

  // Run in every child frame.
  function startFrameAgent(adapter) {
    window.addEventListener('message', (e) => {
      const d = e.data;
      if (e.source !== window.parent || !d || d[TAG] !== 'cmd') return;
      const video = largestVideo();
      if (video) runCommand(adapter, video, d.cmd, d.arg);
    });

    // If the user clicked into the player with the trackpad, keyboard focus
    // is now inside this frame. Forward actions to the parent so navigation
    // keeps working; only do this in frames that actually hold a video, so
    // we don't swallow keys in unrelated iframes (login widgets, etc).
    const input = new VN.Input((action) => {
      if (!largestVideo()) return false;
      window.parent.postMessage({ [TAG]: 'input', action }, '*');
      return true;
    });
    // Gamepad is polled only by the top frame, otherwise every frame would
    // see each button press.
    input.start({ keyboard: true, gamepad: false });
  }

  // Run in the top frame: receive actions forwarded by child frames.
  // handler(action, iframeElement)
  function listenForFrameInput(handler) {
    window.addEventListener('message', (e) => {
      const d = e.data;
      if (!d || d[TAG] !== 'input' || typeof d.action !== 'string') return;
      for (const iframe of document.querySelectorAll('iframe')) {
        if (iframe.contentWindow === e.source) {
          handler(d.action, iframe);
          return;
        }
      }
    });
  }

  VN.player = { command, startFrameAgent, listenForFrameInput, largestVideo };
})(globalThis);
