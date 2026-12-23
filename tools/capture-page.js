// Paste into the browser devtools console to copy the *rendered* page,
// including open shadow roots (web components), to the clipboard. Save the
// result in samples/ (git-ignored: it contains account details).
//
// Optional delay, for UI that hides when you touch the console (player
// controls): set DELAY_MS, then wiggle the mouse over the page.
(() => {
  const DELAY_MS = 0;
  const capture = () => {
    const roots = [];
    (function walk(node) {
      for (const el of node.querySelectorAll('*')) {
        if (el.shadowRoot) {
          roots.push(el.shadowRoot);
          walk(el.shadowRoot);
        }
      }
    })(document);
    const html = document.documentElement.getHTML
      ? document.documentElement.getHTML({ shadowRoots: roots })
      : document.documentElement.outerHTML;
    window.__videonavCapture = html;
    console.log(`captured ${html.length} chars, ${roots.length} shadow roots; run copy(window.__videonavCapture)`);
  };
  DELAY_MS ? setTimeout(capture, DELAY_MS) : capture();
})();
