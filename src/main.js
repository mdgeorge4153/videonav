// Entry point: wires input -> actions -> navigator / player.
(function (root) {
  'use strict';
  const VN = root.VideoNav;
  if (VN.started) return;
  VN.started = true;

  const adapter = VN.pickAdapter();
  if (adapter.shadowDom) VN.queryAll = VN.queryAllDeep;

  if (window !== window.top) {
    VN.player.startFrameAgent(adapter);
    return;
  }

  const highlight = new VN.Highlight();
  const nav = new VN.Navigator(adapter, highlight);
  VN.nav = nav; // handy from the devtools console (content-script context)

  function findPlayer() {
    if (nav.current && nav.current.isConnected && nav.isPlayer(nav.current)) return nav.current;
    return nav.candidates().map((i) => i.el).find((el) => nav.isPlayer(el)) || null;
  }

  function back() {
    const active = document.activeElement;
    if (VN.isEditable(active)) {
      active.blur();
      if (nav.current) highlight.show(nav.current);
      return;
    }
    const menu = VN.openMenu();
    if (menu) {
      menu.trigger.click();
      nav.focus(menu.trigger);
      return;
    }
    const modal = adapter.modalRoot && adapter.modalRoot();
    if (modal) {
      const close = modal.querySelector(adapter.closeSelector);
      if (close) close.click();
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    history.back();
  }

  function handle(action) {
    if (nav.editing) {
      // Changing a <select>: up/down (or left/right) pick, A commits, B cancels.
      if (action === 'up' || action === 'left') nav.stepEdit(-1);
      else if (action === 'down' || action === 'right') nav.stepEdit(1);
      else if (action === 'select') nav.endEdit(true);
      else if (action === 'back') nav.endEdit(false);
      return true;
    }
    const cur = nav.current;
    const onPlayer = !!cur && cur.isConnected && nav.isPlayer(cur);
    const step = adapter.seekSeconds;
    switch (action) {
      case 'left':
      case 'right':
        if (onPlayer && !highlight.hidden) {
          VN.player.command(adapter, cur, 'seek', action === 'left' ? -step : step);
          return true;
        }
      // fall through
      case 'up':
      case 'down':
        nav.move(action);
        return true;
      case 'select':
        if (!cur || !cur.isConnected || highlight.hidden) {
          nav.ensureFocus();
          return true;
        }
        if (onPlayer) return VN.player.command(adapter, cur, 'playPause');
        return nav.activate();
      case 'playPause':
      case 'seekBack':
      case 'seekForward': {
        const player = findPlayer();
        if (!player) return false;
        if (action === 'playPause') return VN.player.command(adapter, player, 'playPause');
        return VN.player.command(adapter, player, 'seek', action === 'seekBack' ? -step : step);
      }
      case 'back':
        back();
        return true;
      case 'skip':
        // Skip intro / recap / next episode, where the site offers it.
        return !!(adapter.skip && adapter.skip());
    }
    return false;
  }

  const shield = new VN.HoverShield(() => highlight.hide());
  shield.on();

  new VN.Input((action, source) => {
    shield.on();
    return handle(action, source);
  }).start();

  VN.player.listenForFrameInput((action, iframe) => {
    // Focus moved into the player iframe (e.g. it was clicked); treat the
    // player as the focused element and handle the action from there.
    if (nav.isPlayer(iframe) && nav.current !== iframe) {
      nav.current = iframe;
      highlight.show(iframe);
    }
    handle(action);
  });

  // Picking up the trackpad hides the ring (and drops the hover shield,
  // above); the next d-pad press brings both back.
  window.addEventListener(
    'mousemove',
    (e) => {
      if (e.isTrusted && (e.movementX || e.movementY)) {
        highlight.hide();
        shield.off();
      }
    },
    { passive: true }
  );

  VN.handle = handle;
})(globalThis);
