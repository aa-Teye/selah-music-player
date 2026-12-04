# Third-party software in Selah for Windows and Mac

## FFmpeg (the built-in converter)

Selah plays songs in rare formats (WMA, APE, AIFF, DSD, WavPack and others) by converting
them with **FFmpeg**, a separate program included with the app.

- FFmpeg is free software, © the FFmpeg developers, https://ffmpeg.org
- The included FFmpeg builds are licensed under the **GNU General Public License,
  version 3 or later** (GPL-3.0-or-later). The full licence text is shipped with the app
  next to the program (`ffmpeg.LICENSE`, inside `app.asar.unpacked/node_modules/ffmpeg-static`).
- Source code: https://ffmpeg.org/download.html
- The builds come from the `ffmpeg-static` package: https://github.com/eugeneware/ffmpeg-static
  (macOS builds by evermeet.cx, Windows builds by gyan.dev; see `ffmpeg.README`).

Selah runs FFmpeg as a separate program and does not change it. You may replace it with
your own build of FFmpeg.

The Mac App Store version of Selah does not include FFmpeg.

## Other parts

- Electron (MIT licence), https://www.electronjs.org
- music-metadata (MIT licence), https://github.com/Borewit/music-metadata
