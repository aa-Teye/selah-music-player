// Your music folders in the Selah computer app: which folders you chose, the songs
// inside them, and the details stored inside each song (title, artist, album, length).
import fs from 'node:fs';
import path from 'node:path';

// Formats the computer app can play (Chromium): the rest are skipped
export const PLAYABLE = ['.mp3', '.m4a', '.m4b', '.mp4a', '.aac', '.wav', '.wave', '.flac', '.ogg', '.oga', '.opus', '.weba', '.webm'];
export const isPlayable = (file) => PLAYABLE.includes(path.extname(file).toLowerCase());

const MAX_DEPTH = 12;
const MAX_SONGS = 50000;

/** True when file is inside folder (or is the folder) */
export function isInside(folder, file) {
  const a = path.resolve(folder);
  const b = path.resolve(file);
  if (process.platform === 'win32') {
    const la = a.toLowerCase();
    const lb = b.toLowerCase();
    return lb === la || lb.startsWith(la.endsWith(path.sep) ? la : la + path.sep);
  }
  return b === a || b.startsWith(a.endsWith(path.sep) ? a : a + path.sep);
}

/** Settings saved in the app's own folder: { folders: [...] } */
export class Settings {
  constructor(file) {
    this.file = file;
    this.data = { folders: [] };
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (saved && Array.isArray(saved.folders)) this.data.folders = saved.folders.filter((f) => typeof f === 'string');
      if (saved && saved.window && typeof saved.window === 'object') this.data.window = saved.window;
    } catch {}
  }
  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
    } catch {}
  }
  get folders() {
    return [...this.data.folders];
  }
  addFolder(folder) {
    const clean = path.resolve(folder);
    // a folder already covered by another one adds nothing
    if (this.data.folders.some((f) => isInside(f, clean))) return false;
    // a new folder that contains old ones replaces them
    this.data.folders = this.data.folders.filter((f) => !isInside(clean, f));
    this.data.folders.push(clean);
    this.save();
    return true;
  }
  removeFolder(folder) {
    const before = this.data.folders.length;
    this.data.folders = this.data.folders.filter((f) => f !== folder);
    if (this.data.folders.length !== before) this.save();
    return this.data.folders.length !== before;
  }
  allows(file) {
    return isPlayable(file) && this.data.folders.some((f) => isInside(f, file));
  }
  /** Where the window was and how big ({ x, y, width, height, maximized }), or null */
  get windowState() {
    const w = this.data.window;
    return w && Number.isFinite(w.width) && Number.isFinite(w.height) ? { ...w } : null;
  }
  saveWindowState(state) {
    this.data.window = state;
    this.save();
  }
}

/** Every playable song file in the folders (skips hidden folders) */
export function findSongs(folders) {
  const songs = [];
  const walk = (dir, depth) => {
    if (depth > MAX_DEPTH || songs.length >= MAX_SONGS) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.isFile() && isPlayable(entry.name)) {
        let stat = null;
        try {
          stat = fs.statSync(full);
        } catch {}
        songs.push({
          path: full,
          name: entry.name,
          folder: path.basename(dir),
          size: stat ? stat.size : 0,
          modified: stat ? Math.round(stat.mtimeMs) : 0
        });
        if (songs.length >= MAX_SONGS) return;
      }
    }
  };
  folders.forEach((f) => walk(f, 0));
  return songs;
}

/**
 * Adds the details stored inside each song. Songs read before (same size and date)
 * come from the cache file, so opening the app again is quick.
 * readTags(file) returns { title, artist, album, duration } or null.
 */
export async function addDetails(songs, { cacheFile, readTags, parallel = 4 }) {
  let cache = {};
  try {
    cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) || {};
  } catch {}
  const fresh = {};
  const out = new Array(songs.length);
  let next = 0;
  const worker = async () => {
    while (next < songs.length) {
      const i = next++;
      const song = songs[i];
      const key = song.path;
      const known = cache[key];
      let tags = null;
      if (known && known.size === song.size && known.modified === song.modified) {
        tags = known.tags;
      } else {
        try {
          tags = await readTags(song.path);
        } catch {
          tags = null;
        }
      }
      fresh[key] = { size: song.size, modified: song.modified, tags };
      out[i] = { ...song, ...(tags || {}) };
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, parallel) }, worker));
  try {
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify(fresh));
  } catch {}
  return out;
}
