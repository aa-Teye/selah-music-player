# Selah for Windows and Mac

The computer version of Selah. It is the same app as on phones (`../mobile`), built for
the web and opened in its own window with [Electron](https://www.electronjs.org/).

## What works on a computer

- YouTube worship videos (official YouTube player), search, artists and Libraries
- Lyrics, daily verse, playlists, loved songs, sleep timer
- Selah account: log in, back up, share lyrics, delete account
- **My Songs:** the first time Selah opens, it scans the whole computer for songs (every
  folder and drive, like the Android app), skipping system folders, programs, games,
  ringtones, voice notes and short sounds. Each time it opens it checks Music, Downloads,
  Desktop, Documents and your added folders for new songs; *Rescan* scans the whole
  computer again. Songs play from where they are: nothing is copied.
- **Every audio format:** MP3, M4A, FLAC, WAV, OGG and OPUS play as they are. WMA, APE,
  AIFF, DSD, WavPack, Apple Lossless and other rare formats play through the built-in
  converter (FFmpeg, see `THIRD_PARTY_NOTICES.md`): converted once to lossless FLAC (about
  2 seconds for a 5-minute song) and kept (up to 4 GB), so they start at once next time.

Not on computers (phone-only): ringtones, the song cutter, editing song details,
notifications, Premium payments. The Mac App Store version (when it comes) scans only
Music and Downloads and has no converter (Apple's rules).

## How it works

- `main.js` opens the window and a small web server at `http://127.0.0.1:47321`
  (`server.js`). Selah's server trusts that address for sign-in, and YouTube's player
  works there. It only answers this computer.
- `preload.cjs` gives Selah's page `window.selahDesktop`: scan the computer, list the
  songs, add folders. Only songs the scan found (or in your folders) are served
  (`music.js`); rare formats go through `convert.js`.
- Tests can point the scans at their own folder with `SELAH_SCAN_ROOTS` and keep settings
  apart with `SELAH_USER_DATA`.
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
