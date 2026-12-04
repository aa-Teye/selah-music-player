// ═════════════════════════════════════════════════════════════════════════
//  SELAH FOR WINDOWS AND MAC (Electron)
//  Opens Selah (the same app as on phones, built for the web) in a window.
//  Selah runs at http://127.0.0.1:47321 inside the app: the Selah server trusts
//  that address for sign-in, and YouTube's official player works there.
//
//  Your music: the first time, Selah scans the whole computer for songs in every
//  format (like the Android app). Each time it opens it checks the usual places
//  (Music, Downloads, Desktop, Documents, your folders) for new songs.
//  "Rescan" in My Songs scans the whole computer again.
// ═════════════════════════════════════════════════════════════════════════
import { app, BrowserWindow, dialog, ipcMain, shell, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, ORIGIN, PORT, HOST } from './server.js';
import { Settings, Library, scanComputer, computerRoots, stillThere, addDetails, finishSongs, samePath } from './music.js';
import { Converter, ffmpegPath } from './convert.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// Tests can keep their settings in a folder of their own
if (process.env.SELAH_USER_DATA) app.setPath('userData', process.env.SELAH_USER_DATA);
let win = null;
let settings = null;
let library = null;
let converter = null;

/** Reads title, artist, album, length and the sound format from inside a song file */
async function readTags(file) {
  const { parseFile } = await import('music-metadata');
  const meta = await parseFile(file, { skipCovers: true, duration: false });
  const c = meta.common || {};
  return {
    title: c.title || undefined,
    artist: c.artist || (Array.isArray(c.artists) ? c.artists[0] : undefined) || undefined,
    album: c.album || undefined,
    duration: meta.format && meta.format.duration ? meta.format.duration : undefined,
    codec: (meta.format && meta.format.codec) || undefined
  };
}

// Only Selah's own page may ask for your songs and folders (not videos or other pages)
const fromSelah = (event) => {
  const url = (event.senderFrame && event.senderFrame.url) || '';
  return url === ORIGIN || url.startsWith(`${ORIGIN}/`);
};

// Tests point the scans at folders of their own (never at your real files)
const testRoots = () => (process.env.SELAH_SCAN_ROOTS ? process.env.SELAH_SCAN_ROOTS.split(path.delimiter).filter(Boolean) : null);

/** The usual places songs end up: checked each time Selah opens */
function usualPlaces() {
  const own = testRoots();
  if (own) return own;
  return ['music', 'downloads', 'desktop', 'documents']
    .map((name) => {
      try {
        return app.getPath(name);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/** The whole computer (the Mac App Store version may only look in Music and Downloads) */
function wholeComputer() {
  const own = testRoots();
  if (own) return own;
  return process.mas ? usualPlaces().slice(0, 2) : computerRoots();
}

const detailsFile = () => path.join(app.getPath('userData'), 'music-details.json');

async function finish(songs, onProgress) {
  const detailed = await addDetails(songs, { cacheFile: detailsFile(), readTags, onProgress });
  return finishSongs(detailed, { canConvert: converter.available });
}

let fullScan = null;

function listenForThePage() {
  ipcMain.handle('music:folders', (event) => (fromSelah(event) ? settings.folders : []));

  ipcMain.handle('music:choose', async (event) => {
    if (!fromSelah(event)) return null;
    const result = await dialog.showOpenDialog(win, {
      title: 'Choose a folder with music',
      buttonLabel: 'Use This Folder',
      defaultPath: app.getPath('music'),
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths[0]) return null;
    settings.addFolder(result.filePaths[0]);
    return result.filePaths[0];
  });

  ipcMain.handle('music:remove', (event, folder) => (fromSelah(event) ? settings.removeFolder(String(folder)) : false));

  ipcMain.handle('music:capabilities', (event) =>
    fromSelah(event) ? { fullScan: !process.mas, convert: converter.available, scanned: library.scanned } : null
  );
  ipcMain.handle('music:has-scanned', (event) => (fromSelah(event) ? library.scanned : true));

  // Quick check: the usual places and your folders, plus the songs found by the last full scan
  ipcMain.handle('music:list', async (event) => {
    if (!fromSelah(event)) return [];
    const canConvert = converter.available;
    const found = await scanComputer([...usualPlaces(), ...settings.folders], { convert: canConvert });
    library.add(found.map((s) => s.path));
    const foundKeys = new Set(found.map((s) => samePath(s.path)));
    const remembered = await stillThere(library.paths.filter((p) => !foundKeys.has(samePath(p))));
    return finish([...found, ...remembered]);
  });

  // Full scan: every folder and drive, with progress shown in Selah
  ipcMain.handle('music:scan-computer', async (event) => {
    if (!fromSelah(event)) return [];
    if (fullScan) return fullScan;
    const send = (p) => {
      try {
        if (!event.sender.isDestroyed()) event.sender.send('music:progress', p);
      } catch {}
    };
    fullScan = (async () => {
      const roots = [...wholeComputer(), ...settings.folders];
      const found = await scanComputer(roots, { convert: converter.available, onProgress: (p) => send({ step: 'search', ...p }) });
      library.replace(found.map((s) => s.path));
      return finish(found, (done, total) => send({ step: 'details', done, total, found: found.length }));
    })().finally(() => {
      fullScan = null;
    });
    return fullScan;
  });
}

/** The window's last place and size, if it still fits on one of the screens */
function savedWindowPlace() {
  const w = settings.windowState;
  if (!w) return {};
  const fits = screen.getAllDisplays().some(({ workArea: a }) =>
    Number.isFinite(w.x) && Number.isFinite(w.y) &&
    w.x < a.x + a.width - 80 && w.x + w.width > a.x + 80 && w.y >= a.y - 10 && w.y < a.y + a.height - 80
  );
  return fits ? { x: w.x, y: w.y, width: w.width, height: w.height } : { width: w.width, height: w.height };
}

function openWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    ...savedWindowPlace(),
    minWidth: 380,
    minHeight: 560,
    title: 'Selah',
    backgroundColor: '#08090C',
    autoHideMenuBar: true,
    icon: path.join(here, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // keep music and videos going when the window is in the background
      backgroundThrottling: false
    }
  });

  // Links to other websites open in your normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url === ORIGIN || url.startsWith(`${ORIGIN}/`)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });

  if (settings.windowState && settings.windowState.maximized) win.maximize();
  // Remember the window's place and size for next time
  win.on('close', () => {
    try {
      settings.saveWindowState({ ...win.getNormalBounds(), maximized: win.isMaximized() });
    } catch {}
  });

  win.loadURL(`${ORIGIN}/`);
  win.on('closed', () => {
    win = null;
  });
}

// One Selah at a time (the second one just brings the first to the front)
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    const data = app.getPath('userData');
    settings = new Settings(path.join(data, 'selah-desktop.json'));
    library = new Library(path.join(data, 'music-library.json'));
    // The Mac App Store version has no converter (FFmpeg's licence does not fit the App Store)
    converter = new Converter({ ffmpeg: process.mas ? null : ffmpegPath(here), cacheDir: path.join(data, 'converted') });
    const server = createServer({
      webDir: path.join(here, 'web'),
      isMusicAllowed: (file) => settings.allows(file) || library.has(file),
      convert: converter.available ? (file) => converter.convert(file) : null
    });
    server.on('error', (err) => {
      dialog.showErrorBox(
        'Selah could not start',
        err && err.code === 'EADDRINUSE'
          ? `Another program is using Selah's address (${HOST}:${PORT}). Close it and open Selah again.`
          : `Something went wrong: ${err && err.message}`
      );
      app.quit();
    });
    server.listen(PORT, HOST, () => {
      listenForThePage();
      openWindow();
    });

    app.on('activate', () => {
      if (!win && server.listening) openWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
