// ═════════════════════════════════════════════════════════════════════════
//  SELAH — MUSIC ON THE COMPUTER (Windows and Mac app)
//  The Selah computer app (desktop/, Electron) gives the page a small helper,
//  window.selahDesktop. You choose your music folders; the app lists the songs
//  in them and plays each file straight from there (nothing is copied).
//  On the website there is no helper: your own music files need the computer app.
// ═════════════════════════════════════════════════════════════════════════
import { Id3Service } from './id3Service';

export const desktop = () => (typeof window !== 'undefined' && window.selahDesktop) || null;
export const isDesktopApp = () => Boolean(desktop());

/** The music folders you chose in the computer app */
export async function musicFolders() {
  const d = desktop();
  if (!d) return [];
  try {
    return (await d.getMusicFolders()) || [];
  } catch {
    return [];
  }
}

/** Opens the computer's folder window; returns the folder you chose (or null) */
export async function chooseMusicFolder() {
  const d = desktop();
  if (!d) return null;
  return (await d.chooseMusicFolder()) || null;
}

/** Stops listing a folder's songs (the files stay on the computer) */
export async function removeMusicFolder(folder) {
  const d = desktop();
  if (!d) return false;
  return Boolean(await d.removeMusicFolder(folder));
}

/** One song file from the computer app's list → a Selah track */
export function desktopFileToTrack(file, fileUrl) {
  const fromName = Id3Service.parseFilenameMetadata(file.name || '');
  const title = file.title || fromName.title;
  const artist = file.artist || fromName.artist;
  const now = Date.now();
  return {
    id: `local-desk-${file.path}`,
    title,
    artist,
    album: file.album || fromName.album,
    folder: file.folder || 'Music',
    duration: file.duration > 0 ? Math.round(file.duration) : 0,
    category: 'local',
    sourceType: 'local',
    uri: fileUrl(file.path),
    coverUrl: Id3Service.generateCuratedArtwork(title, artist),
    addedAt: file.modified || now,
    scannedAt: now
  };
}

/**
 * Lists every song in your music folders.
 * Same answer as the phone scan: { success, tracks, platformScan, kinds, noFolder? }
 */
export async function scanDesktopMusic({ onProgress } = {}) {
  const d = desktop();
  if (!d) return { success: true, tracks: [], platformScan: 'website', kinds: ['local-desk-'] };
  try {
    const folders = await musicFolders();
    if (folders.length === 0) {
      return { success: true, tracks: [], platformScan: 'desktop', kinds: ['local-desk-'], noFolder: true };
    }
    const files = (await d.listMusic()) || [];
    const tracks = files.map((f) => desktopFileToTrack(f, d.fileUrl));
    if (onProgress && tracks.length > 0) onProgress(tracks.length, tracks);
    return { success: true, tracks, platformScan: 'desktop', kinds: ['local-desk-'] };
  } catch (err) {
    return { success: false, tracks: [], platformScan: 'desktop', error: (err && err.message) || 'Could not read your music folders' };
  }
}
