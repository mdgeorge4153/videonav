# VideoNav

> **Disclaimer:** this project is vibe coded. It was written almost
> entirely by an AI assistant (Claude), and the code has only been skimmed,
> not carefully reviewed. It's been tried by hand on a few sites, but expect
> rough edges, and read the code before relying on it for anything that
> matters. It is **not maintained**: issues and pull requests won't be
> looked at. Fork it if you want to change it.

A Chrome extension that makes streaming sites usable with a controller (or
just the arrow keys), aimed at the Steam Deck. A highlight ring moves between
links, cards and buttons with the D-pad; the video player is one of the stops.

Supported: **Dropout**, **Netflix** (early), **Disney+** (early; not yet tried on the real site).

**Just want to install it on a Steam Deck?** See
[INSTALL-STEAMDECK.md](INSTALL-STEAMDECK.md).

## Controls

| Action                  | Gamepad          | Keyboard          |
| ----------------------- | ---------------- | ----------------- |
| Move                    | D-pad / L-stick  | Arrow keys        |
| Activate                | A                | Enter             |
| Back / close dialog     | B                | Escape, Backspace |
| Play / pause            | X, Start         | Space, K          |
| Seek −10s / +10s        | LB / RB          | J / L             |
| Skip intro / next ep.   | Y                | S                 |

When the **player is highlighted**: A plays or pauses, left/right seek, and
up/down move off the player to the rest of the page.

While typing in a search field, keys go to the field. Up, down or Escape
leaves it. On the Deck, press **Steam + X** to bring up the on-screen
keyboard; opening Dropout's search puts the cursor in the box for you.

Dropdowns (e.g. Dropout's season picker) can't be opened by a controller, so
A starts changing one in place (the ring turns yellow), up/down pick, A
confirms and B cancels.

Moving the mouse/trackpad hides the ring; the next D-pad press brings it back.
While you're using the controller, an invisible sheet over the page stops a
parked mouse cursor from triggering hover popups (and hides the cursor); any
real mouse use removes it.

## Install (development)

1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** →
   choose this folder.
2. After editing code, click the reload icon on the extension card, then
   reload the site.

### On the Steam Deck

EmuDeck's Cloud Services launch the Chrome flatpak (`com.google.Chrome`) at
the service's URL, so the extension goes into that Chrome's profile:

1. Switch to Desktop Mode and copy this folder to the Deck (e.g. `~/videonav`).
2. Open Chrome from the app menu, then load the folder unpacked as above.
3. Back in Game Mode, launch Dropout from the Cloud Services collection.

If the extension doesn't seem to load in Game Mode, the launcher may be using
a different Chrome profile. Check the launcher script for a
`--user-data-dir` or `--profile-directory` flag.

### Steam Input

The extension reads the controller directly through the browser's Gamepad
API, and also responds to keys. Try these in order:

1. **Gamepad template, trackpad as mouse.** Keep the right trackpad as a mouse
   for anything the extension misses. If the D-pad moves the ring, you're done.
2. **Keyboard mapping.** If Chrome doesn't see the controller, map the
   buttons to the keys in the table above (D-pad → arrows, A → Enter,
   B → Escape, X → Space, LB → J, RB → L).

If a button press triggers an action twice, it's arriving both as a key and as
a gamepad button. The extension filters out an identical action arriving from
the other source within 60ms, but it's cleaner to remove one of the two
mappings.

## Development

```
npm test               # unit tests for the navigation geometry (node, no deps)
npm run test:browser   # end-to-end test in headless Chrome (needs Chrome installed)
```

`test/playground.html` can also be opened directly in Chrome to try navigation
by hand without installing the extension.

### Layout

- `src/spatial.js` – pure geometry: which element is "next" in a direction
- `src/navigator.js` – collects candidate elements, moves focus, clicks
- `src/input.js` – keyboard + gamepad → actions (with key repeat)
- `src/player.js` – play/pause/seek, including players in cross-origin iframes
- `src/highlight.js` – the focus ring overlay
- `src/sites/*.js` – per-site adapters (selectors, player hooks)
- `src/main.js` – wiring

### Adding a site

Add `src/sites/<site>.js` calling `VideoNav.registerSite({...})` (see the
field list in `src/sites/generic.js`). Then add the file and the site's URL
patterns (including any player iframe origin) to `manifest.json`.

Saved pages for working on selectors go in `samples/` (git-ignored: they
contain account details). Save the *rendered* page, not "Save As": paste
`tools/capture-page.js` into the browser console (it also captures web
components' shadow DOM), then run `copy(window.__videonavCapture)` and paste
into a file.
