// The small helper Selah's page can use in the computer app: window.selahDesktop
// (your music folders and their songs). Nothing else from the computer is shared.
const { contextBridge, ipcRenderer } = require('electron');

const ORIGIN = 'http://127.0.0.1:47321';

contextBridge.exposeInMainWorld('selahDesktop', {
  platform: process.platform,
  getMusicFolders: () => ipcRenderer.invoke('music:folders'),
  chooseMusicFolder: () => ipcRenderer.invoke('music:choose'),
  removeMusicFolder: (folder) => ipcRenderer.invoke('music:remove', folder),
  listMusic: () => ipcRenderer.invoke('music:list'),
  // ends with the file name, so Selah can see the song's type (Song.mp3, Song.flac, ...)
  fileUrl: (file) => {
    const name = String(file).split(/[\\/]/).pop();
    return `${ORIGIN}/music/${encodeURIComponent(name)}?path=${encodeURIComponent(file)}`;
  }
});
