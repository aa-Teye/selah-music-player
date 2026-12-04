// Your music in the Selah computer app: the folders you chose, the songs Selah found on
// this computer, and the details stored inside each song (title, artist, album, length).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Formats the computer app plays as they are (Chromium)
export const PLAYABLE = ['.mp3', '.m4a', '.m4b', '.mp4a', '.aac', '.wav', '.wave', '.flac', '.ogg', '.oga', '.opus', '.weba', '.webm'];
// Formats the built-in converter (FFmpeg) turns into FLAC the first time they play.
// (MIDI, ringtone formats and copy-protected .m4p cannot be played at all, so they are not listed.)
export const CONVERTIBLE = [
  '.wma', '.ape', '.aif', '.aiff', '.aifc', '.wv', '.tta', '.dsf', '.dff', '.amr', '.awb', '.3ga',
  '.ac3', '.eac3', '.mka', '.caf', '.spx', '.mp2', '.mpga', '.adts', '.alac'
];

const extOf = (file) => path.extname(file).toLowerCase();
export const isPlayable = (file) => PLAYABLE.includes(extOf(file));
export const needsConverting = (file) => CONVERTIBLE.includes(extOf(file));
/** A song Selah can list: playable as it is, or (with the converter) after converting */
export const isAudio = (file, { convert = true } = {}) => isPlayable(file) || (convert && needsConverting(file));

const MAX_SONGS = 50000;
// Smaller files are beeps and sound effects, not songs
export const MIN_BYTES = 40 * 1024;
// Shorter sounds are notification sounds and jingles, not songs (when the length is known)
export const MIN_SECONDS = 20;

// Folders that hold the computer's system, programs and games (full of sound effects), never songs
const SKIP_FOLDERS = new Set([
  // Windows
  'windows', 'program files', 'program files (x86)', 'programdata', '$recycle.bin', 'system volume information',
  'appdata', 'recovery', 'perflogs', 'msocache', '$windows.~bt', '$windows.~ws', 'windowsapps', 'intel', 'amd', 'nvidia',
  // Mac
  'library', 'applications', 'system', 'private', 'cores', 'usr', 'bin', 'sbin', 'opt', 'etc', 'var', 'dev',
  // programs, games and code
  'node_modules', 'site-packages', '__pycache__', 'steamapps', 'epic games', 'riot games', 'origin games', 'ea games',
  'ubisoft game launcher', 'xboxgames'
]);
// Mac "packages" that look like folders: apps, photo libraries, music projects
const SKIP_ENDINGS = ['.app', '.bundle', '.framework', '.photoslibrary', '.logicx', '.band', '.plugin', '.vst', '.vst3', '.component'];
export function skipFolder(name) {
  const n = name.toLowerCase();
  return n.startsWith('.') || SKIP_FOLDERS.has(n) || SKIP_ENDINGS.some((e) => n.endsWith(e));
}

// Phone sounds and private recordings are not music (the same rules as on Android)
const EXCLUDED = [/[\\/](notifications?|ringtones?|alarms?)[\\/]/i, /whatsapp voice notes/i, /[\\/](call ?recordings?|callrecord(?:ing)?s?)[\\/]/i];
const VOICE_NOTE = /^PTT-\d{8}-WA\d+\.(opus|ogg|m4a|aac)$/i;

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

/** One spelling per file (Windows ignores upper and lower case in names) */
export const samePath = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));

/** Settings saved in the app's own folder: { folders: [...], window: {...} } */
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
    return isAudio(file) && this.data.folders.some((f) => isInside(f, file));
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

/** The songs Selah found on this computer, remembered between launches (only these can be played) */
export class Library {
  constructor(file) {
    this.file = file;
    this.items = new Map(); // one spelling → the file's real name
    this.scannedAt = 0;
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (saved && Array.isArray(saved.paths)) saved.paths.filter((p) => typeof p === 'string').forEach((p) => this.items.set(samePath(p), p));
      if (saved && Number.isFinite(saved.scannedAt)) this.scannedAt = saved.scannedAt;
    } catch {}
  }
  /** Has the whole computer been scanned at least once? */
  get scanned() {
    return this.scannedAt > 0;
  }
  /** The songs' real file names */
  get paths() {
    return [...this.items.values()];
  }
  has(file) {
    return isAudio(file) && this.items.has(samePath(file));
  }
  /** After a full scan: exactly these songs */
  replace(files) {
    this.items = new Map(files.map((f) => [samePath(f), path.resolve(f)]));
    this.scannedAt = Date.now();
    this.save();
  }
  /** After a quick check: these songs too */
  add(files) {
    const before = this.items.size;
    files.forEach((f) => {
      const key = samePath(f);
      if (!this.items.has(key)) this.items.set(key, path.resolve(f));
    });
    if (this.items.size !== before) this.save();
  }
  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify({ scannedAt: this.scannedAt, paths: this.paths }));
    } catch {}
  }
}

/** Where a full scan looks: every drive on Windows; your home folder and other drives on a Mac */
export function computerRoots({ platform = process.platform, home = os.homedir() } = {}) {
  if (platform === 'win32') {
    const roots = [];
    for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
      const root = `${letter}:\\`;
      try {
        if (fs.existsSync(root)) roots.push(root);
      } catch {}
    }
    return roots;
  }
  const roots = [home];
  if (platform === 'darwin') {
    roots.push('/Users/Shared');
    // other drives (USB sticks, external disks); the Mac's own disk appears there only as a link, which is skipped
    try {
      for (const d of fs.readdirSync('/Volumes', { withFileTypes: true })) {
        if (d.isDirectory()) roots.push(path.join('/Volumes', d.name));
      }
    } catch {}
  } else {
    roots.push('/media', '/mnt');
  }
  return roots.filter((r) => {
    try {
      return fs.existsSync(r);
    } catch {
      return false;
    }
  });
}

/**
 * Looks through folders (or whole drives) for songs without freezing the app.
 * Links are not followed (no loops, no counting a drive twice).
 * onProgress({ folders, files, found, folder }) is called a few times a second.
 */
export async function scanComputer(roots, { convert = true, onProgress, shouldStop, maxDepth = 24 } = {}) {
  const songs = [];
  const seen = new Set();
  let folders = 0;
  let files = 0;
  let last = 0;
  const report = (folder, force) => {
    const now = Date.now();
    if (onProgress && (force || now - last > 200)) {
      last = now;
      onProgress({ folders, files, found: songs.length, folder });
    }
  };
  const queue = roots.map((r) => ({ dir: path.resolve(r), depth: 0 }));
  const visited = new Set();
  for (let i = 0; i < queue.length && songs.length < MAX_SONGS; i++) {
    if (shouldStop && shouldStop()) break;
    const { dir, depth } = queue[i];
    const dirKey = samePath(dir);
    if (visited.has(dirKey)) continue;
    visited.add(dirKey);
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      continue; // no permission, or the drive went away
    }
    folders++;
    for (const entry of entries) {
      const name = entry.name;
      const full = path.join(dir, name);
      if (entry.isDirectory()) {
        if (depth < maxDepth && !skipFolder(name)) queue.push({ dir: full, depth: depth + 1 });
      } else if (entry.isFile()) {
        files++;
        if (name.startsWith('.') || !isAudio(name, { convert }) || VOICE_NOTE.test(name)) continue;
        if (EXCLUDED.some((re) => re.test(full))) continue;
        const key = samePath(full);
        if (seen.has(key)) continue;
        let stat;
        try {
          stat = await fsp.stat(full);
        } catch {
          continue;
        }
        if (stat.size < MIN_BYTES) continue;
        seen.add(key);
        songs.push({ path: full, name, folder: path.basename(dir), size: stat.size, modified: Math.round(stat.mtimeMs) });
        if (songs.length >= MAX_SONGS) break;
      }
    }
    report(dir);
  }
  report('', true);
  return songs;
}

/** Song files that still exist, as scan entries (for songs remembered from the last full scan) */
export async function stillThere(files) {
  const out = [];
  for (const file of files) {
    try {
      const stat = await fsp.stat(file);
      if (stat.isFile()) {
        out.push({
          path: file,
          name: path.basename(file),
          folder: path.basename(path.dirname(file)),
          size: stat.size,
          modified: Math.round(stat.mtimeMs)
        });
      }
    } catch {}
  }
  return out;
}

/**
 * Adds the details stored inside each song. Songs read before (same size and date)
 * come from the cache file, so opening the app again is quick.
 * readTags(file) returns { title, artist, album, duration, codec } or null.
 */
export async function addDetails(songs, { cacheFile, readTags, parallel = 4, onProgress }) {
  let cache = {};
  try {
    cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) || {};
  } catch {}
  const fresh = {};
  const out = new Array(songs.length);
  let next = 0;
  let done = 0;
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
      done++;
      if (onProgress && done % 50 === 0) onProgress(done, songs.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, parallel) }, worker));
  if (onProgress) onProgress(songs.length, songs.length);
  try {
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify(fresh));
  } catch {}
  return out;
}

/**
 * The final list: no short sounds, and which songs need the converter
 * (rare formats, and Apple Lossless inside .m4a files).
 */
export function finishSongs(songs, { canConvert }) {
  return songs
    .filter((s) => !(s.duration > 0 && s.duration < MIN_SECONDS))
    .map((s) => {
      const convert = needsConverting(s.path) || (isPlayable(s.path) && /alac/i.test(s.codec || ''));
      return { ...s, convert: Boolean(canConvert && convert) };
    })
    .filter((s) => canConvert || !needsConverting(s.path));
}

/** Every song in the folders (the quick check and chosen folders) */
export function findSongs(folders, options) {
  return scanComputer(folders, options);
}
