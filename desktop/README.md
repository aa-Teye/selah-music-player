# Selah for Windows and Mac

The computer version of Selah. It is the same app as on phones (`../mobile`), built for
the web and opened in its own window with [Electron](https://www.electronjs.org/).

## What works on a computer

- YouTube worship videos (official YouTube player), search, artists and Libraries
- Lyrics, daily verse, playlists, loved songs, sleep timer
- Selah account: log in, back up, share lyrics, delete account
- **My Songs:** choose your music folders (for example *Music*). Selah lists every song in
  them and plays each file from where it is. Nothing is copied. New songs show up when
  Selah opens, or with *Rescan*.

Not on computers (phone-only): ringtones, the phone's media scan, notifications,
Premium payments.

## How it works

- `main.js` opens the window and a small web server at `http://127.0.0.1:47321`
  (`server.js`). Selah's server trusts that address for sign-in, and YouTube's player
  works there. It only answers this computer.
- `preload.cjs` gives Selah's page `window.selahDesktop`: choose a music folder,
  list its songs. Song files are only served from the folders you chose (`music.js`).
- `../mobile/src/services/desktopMusic.js` is the page side of My Songs.

## Commands (in this folder)

```bash
npm install          # once
npm test             # tests for the server and music folders
npm start            # build Selah for the web and open the computer app
npm run start:quick  # open it again without rebuilding
npm run dist:mac     # make the Mac installer (dist/*.dmg)
```

Windows installers are built in GitHub's cloud: on GitHub open **Actions ›
Selah for Windows and Mac › Run workflow**. When it finishes, download
`selah-windows` and `selah-mac` from the run's **Artifacts**.

## Before the app stores

The installers are not signed yet, so Windows shows "Windows protected your PC"
(*More info › Run anyway*) and a Mac asks you to open it from *System Settings ›
Privacy & Security*. For the Microsoft Store and the Mac App Store the app must be signed
with your developer certificates; that is the next step.
