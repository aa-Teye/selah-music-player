// ═════════════════════════════════════════════════════════════════════════
//  SELAH FOR WINDOWS AND MAC (Electron)
//  Opens Selah (the same app as on phones, built for the web) in a window.
//  Selah runs at http://127.0.0.1:47321 inside the app: the Selah server trusts
//  that address for sign-in, and YouTube's official player works there.
// ═════════════════════════════════════════════════════════════════════════
import { app, BrowserWindow, dialog, ipcMain, shell, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, ORIGIN, PORT, HOST } from './server.js';
import { Settings, findSongs, addDetails } from './music.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// Tests can keep their settings in a folder of their own
if (process.env.SELAH_USER_DATA) app.setPath('userData', process.env.SELAH_USER_DATA);
let win = null;
let settings = null;

/** Reads title, artist, album and length from inside a song file */
async function readTags(file) {
  const { parseFile } = await import('music-metadata');
  const meta = await parseFile(file, { skipCovers: true, duration: false });
  const c = meta.common || {};
  return {
    title: c.title || undefined,
    artist: c.artist || (Array.isArray(c.artists) ? c.artists[0] : undefined) || undefined,
    album: c.album || undefined,
    duration: meta.format && meta.format.duration ? meta.format.duration : undefined
  };
}

// Only Selah's own page may ask for your folders (not videos or other pages)
const fromSelah = (event) => {
  const url = (event.senderFrame && event.senderFrame.url) || '';
  return url === ORIGIN || url.startsWith(`${ORIGIN}/`);
};

function listenForThePage() {
  ipcMain.handle('music:folders', (event) => (fromSelah(event) ? settings.folders : []));

  ipcMain.handle('music:choose', async (event) => {
    if (!fromSelah(event)) return null;
    const result = await dialog.showOpenDialog(win, {
      title: 'Choose your music folder',
      buttonLabel: 'Use This Folder',
      defaultPath: app.getPath('music'),
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths[0]) return null;
    settings.addFolder(result.filePaths[0]);
    return result.filePaths[0];
  });

  ipcMain.handle('music:remove', (event, folder) => (fromSelah(event) ? settings.removeFolder(String(folder)) : false));

  ipcMain.handle('music:list', async (event) => {
    if (!fromSelah(event)) return [];
    const songs = findSongs(settings.folders);
    return addDetails(songs, { cacheFile: path.join(app.getPath('userData'), 'music-details.json'), readTags });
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
    settings = new Settings(path.join(app.getPath('userData'), 'selah-desktop.json'));
    const server = createServer({ webDir: path.join(here, 'web'), isMusicAllowed: (file) => settings.allows(file) });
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
