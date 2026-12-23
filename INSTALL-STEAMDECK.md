# Installing VideoNav on a Steam Deck

VideoNav is a Chrome extension that lets you navigate streaming sites with
the Deck's controls: the D-pad moves a highlight between shows and
buttons, A selects, B goes back. It works on **Dropout** and, in early
versions, **Netflix** and **Disney+**.

It assumes you watch these services through **EmuDeck's Cloud Services**
(or any setup that opens the site in Google Chrome).

Setup takes about 10 minutes, all in **Desktop Mode**
(Steam button → Power → Switch to Desktop).

## 1. Download it

Open **Konsole** from the app menu and run:

```
git clone https://github.com/mdgeorge4153/videonav.git ~/videonav
```

(If `git` isn't found, open the GitHub page in a browser instead, click
**Code → Download ZIP**, and unzip it so the folder is `/home/deck/videonav`.)

## 2. Let Chrome read the folder

Chrome on the Deck is a Flatpak and can't see most of your home folder by
default. In Konsole:

```
flatpak override --user --filesystem=/home/deck/videonav:ro com.google.Chrome
```

## 3. Add it to Chrome

1. Open **Google Chrome** from the app menu. Use this Chrome, not a
   different browser.
2. Go to `chrome://extensions` (type it in the address bar).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `videonav` folder in your home
   folder (the one containing `manifest.json`).

"VideoNav" should now appear in the list. To check it: open
`watch.dropout.tv`, `netflix.com` or `disneyplus.com` in this Chrome and press an arrow key.
A blue box should appear around something on the page.

## 4. Set up the controller (Game Mode)

Switch back to Game Mode and find the service in your library
(EmuDeck puts them in a "Cloud Services" collection). Open its
**controller settings** (the controller icon on its page):

- **First try the "Gamepad" template**, ideally with the right trackpad set
  as a mouse. Launch the service and press the D-pad. If the blue box moves,
  you're done.
- **If the D-pad does nothing**, Chrome isn't seeing the controller. Edit
  the layout and map the buttons to keyboard keys:

  | Button | Key        |
  | ------ | ---------- |
  | D-pad  | Arrow keys |
  | A      | Enter      |
  | B      | Escape     |
  | X      | Space      |
  | Y      | S          |
  | LB     | J          |
  | RB     | L          |

## Controls

- **D-pad / left stick**: move the highlight. Rows scroll by themselves
  when you go past the end.
- **A**: select. On the video itself, A plays and pauses.
- **B**: back, or close a popup.
- **X / Start**: play or pause.
- **LB / RB**: back or forward 10 seconds. Left/right also do this while
  the video is highlighted.
- **Y**: skip the intro, or go to the next episode (Netflix, Disney+).
- **Dropdowns** (like Dropout's season picker): press A, pick with up/down,
  then A to confirm or B to cancel.
- **Typing a search**: press **Steam + X** for the on-screen keyboard.

Touching the trackpad hides the blue box; the next D-pad press brings it
back.

## Updating

In Desktop Mode, in Konsole:

```
cd ~/videonav && git pull
```

Then open `chrome://extensions` in Chrome and click the reload (↻) icon on
the VideoNav card.

## If something's wrong

- **Works in Desktop Mode but not in Game Mode:** the launcher may use a
  different Chrome profile. Look at the launcher's command for
  `--user-data-dir` or `--profile-directory`; if there is one, the extension
  has to be loaded in that profile.
- **"Manifest file is missing or unreadable":** you picked the wrong
  folder, or step 2 didn't take effect. Choose the folder that directly
  contains `manifest.json`, then restart Chrome.
- **Anything else:** this project isn't maintained, so there's no support.
  Ask whoever pointed you here.
