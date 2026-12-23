// Site adapters. Each adapter tells the navigator what counts as a navigable
// element on that site and how to drive its player. Fields:
//
//   name            for logging
//   matches(loc)    true if this adapter handles the given location
//   selector        CSS selector for navigable elements
//   playerSelector  CSS selector for the video player (a <video>, a container
//                   around one, or an <iframe>); it is navigable too, and while
//                   it is focused left/right seek and select plays/pauses
//   filter(el)      optional extra filter on candidates
//   modalRoot()     optional: element to confine navigation to (open dialog)
//   closeSelector   inside a modal, what Back clicks to close it
//   hoverOnFocus    dispatch mouseover/enter on focus (for hover-only menus)
//   seekSeconds     seek step
//   carousel(el)    optional: if el is in a carousel, return {root, page(dir)}.
//                   Left/right then stay within root; at its edge page(dir)
//                   is called and resolves to the element to focus next.
//   shadowDom       also navigate inside open shadow roots (web components)
//   controls        optional {playPause(video), seek(video, delta)} overrides
//                   for sites where setting currentTime directly misbehaves
(function (root) {
  'use strict';
  const VN = (root.VideoNav = root.VideoNav || {});

  // Things that are controls in their own right (vs. merely focusable).
  const STRONG = [
    'a[href]',
    'button:not([disabled])',
    'input:not([type="hidden"]):not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    'summary',
    '[role="button"]',
    '[role="link"]',
    '[role="tab"]',
    '[role="menuitem"]',
    '[role="option"]',
    '[role="checkbox"]',
    '[role="switch"]',
    // Custom-styled checkboxes hide the real <input> behind its label; the
    // navigator keeps a label only when its control isn't itself navigable.
    'label[for]',
  ];
  const GENERIC_SELECTOR = STRONG.concat(['[tabindex]:not([tabindex="-1"])']).join(', ');
  VN.STRONG_SELECTOR = STRONG.join(', ');

  function visible(el) {
    if (!el || (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  // An open custom dropdown: {trigger, menu}, or null. Signalled by a
  // trigger with aria-expanded="true"; the menu is its aria-controls target
  // or, failing that, the last visible role=menu/listbox (often portalled
  // outside the dialog that holds the trigger).
  function openMenu() {
    const triggers = VN.queryAll(document, '[aria-expanded="true"][aria-haspopup]');
    for (let i = triggers.length - 1; i >= 0; i--) {
      const trigger = triggers[i];
      const id = trigger.getAttribute('aria-controls');
      let menu = id && document.getElementById(id);
      if (!visible(menu)) {
        menu = VN.queryAll(document, '[role="menu"], [role="listbox"]').reverse().find(visible);
      }
      if (visible(menu)) return { trigger, menu };
    }
    return null;
  }
  VN.openMenu = openMenu;

  function defaultModalRoot() {
    const m = openMenu();
    if (m) return m.menu;
    const dialogs = VN.queryAll(document, 'dialog[open], [role="dialog"], [aria-modal="true"]');
    // The last one in document order is usually the top-most.
    for (let i = dialogs.length - 1; i >= 0; i--) {
      const d = dialogs[i];
      if (d.checkVisibility && !d.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const r = d.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return d;
    }
    return null;
  }

  const generic = {
    name: 'generic',
    matches: () => true,
    selector: GENERIC_SELECTOR,
    playerSelector: 'video',
    modalRoot: defaultModalRoot,
    closeSelector:
      '[aria-label*="close" i], [aria-label*="dismiss" i], button.close, .close-button, [data-dismiss]',
    hoverOnFocus: false,
    seekSeconds: 10,
  };

  // Later registrations win over earlier ones; generic is the fallback.
  VN.sites = [];
  VN.GENERIC_SELECTOR = GENERIC_SELECTOR;
  VN.registerSite = function (adapter) {
    VN.sites.unshift(Object.assign({}, generic, adapter));
  };
  VN.pickAdapter = function (loc = window.location) {
    return VN.sites.find((a) => a.matches(loc)) || generic;
  };
  VN.genericAdapter = generic;
})(globalThis);
