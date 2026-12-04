// The small helper Selah's page can use in the computer app: window.selahDesktop
// (your songs and music folders). Nothing else from the computer is shared.
const { contextBridge, ipcRenderer } = require('electron');

const ORIGIN = 'http://127.0.0.1:47321';

contextBridge.exposeInMainWorld('selahDesktop', {
  platform: process.platform,
  getMusicFolders: () => ipcRenderer.invoke('music:folders'),
  chooseMusicFolder: () => ipcRenderer.invoke('music:choose'),
  removeMusicFolder: (folder) => ipcRenderer.invoke('music:remove', folder),
  // what this computer app can do: { fullScan, convert, scanned }
  capabilities: () => ipcRenderer.invoke('music:capabilities'),
  hasScanned: () => ipcRenderer.invoke('music:has-scanned'),
  // quick check (the usual places, your folders and songs found before)
  listMusic: () => ipcRenderer.invoke('music:list'),
  // the whole computer, every folder and drive
  scanComputer: () => ipcRenderer.invoke('music:scan-computer'),
  // progress of the whole-computer scan: callback({ step, folders, files, found, done, total })
  onScanProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('music:progress', listener);
    return () => ipcRenderer.removeListener('music:progress', listener);
  },
  // ends with the file name, so Selah can see the song's type (Song.mp3, Song.wma, ...);
  // convert: play a rare format through the built-in converter
  fileUrl: (file, convert) => {
    const name = String(file).split(/[\\/]/).pop();
    return `${ORIGIN}/music/${encodeURIComponent(name)}?path=${encodeURIComponent(file)}${convert ? '&convert=1' : ''}`;
  }
});
