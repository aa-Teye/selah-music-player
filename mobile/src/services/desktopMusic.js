// ═════════════════════════════════════════════════════════════════════════
//  SELAH — MUSIC ON THE COMPUTER (Windows and Mac app)
//  The Selah computer app (desktop/, Electron) gives the page a small helper,
//  window.selahDesktop. Like the Android app, it finds the songs on the computer
//  by itself: the first time it scans the whole computer (every folder and drive,
//  every audio format); each time Selah opens it checks the usual places for new
//  songs; "Rescan" scans the whole computer again. Songs play from where they are
//  (nothing is copied); rare formats (WMA, APE, AIFF, ...) go through the app's
//  built-in converter. On the website there is no helper: your own music files
//  need the computer app.
// ═════════════════════════════════════════════════════════════════════════
import { Id3Service } from './id3Service';

export const desktop = () => (typeof window !== 'undefined' && window.selahDesktop) || null;
export const isDesktopApp = () => Boolean(desktop());
/** 'darwin' (Mac), 'win32' (Windows), or '' on the website */
export const desktopPlatform = () => (desktop() && desktop().platform) || '';

/** The extra music folders you added in the computer app */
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
  const track = {
    id: `local-desk-${file.path}`,
    title,
    artist,
    album: file.album || fromName.album,
    folder: file.folder || 'Music',
    duration: file.duration > 0 ? Math.round(file.duration) : 0,
    category: 'local',
    sourceType: 'local',
    uri: fileUrl(file.path, Boolean(file.convert)),
    coverUrl: Id3Service.generateCuratedArtwork(title, artist),
    addedAt: file.modified || now,
    scannedAt: now
  };
  // plays through the built-in converter (a rare format such as WMA or APE)
  if (file.convert) track.converted = true;
  return track;
}

/**
 * Finds the songs on this computer. The first time (or with full: true) it scans the
 * whole computer and reports onProgress(found, [], progress) as it goes; otherwise it
 * is the quick check. Same answer as the phone scan: { success, tracks, platformScan, kinds }
 */
export async function scanDesktopMusic({ onProgress, full = false } = {}) {
  const d = desktop();
  if (!d) return { success: true, tracks: [], platformScan: 'website', kinds: ['local-desk-'] };
  try {
    const firstTime = d.hasScanned ? !(await d.hasScanned()) : false;
    let files;
    if (d.scanComputer && (full || firstTime)) {
      const stop = d.onScanProgress
        ? d.onScanProgress((p) => {
            if (onProgress && p) onProgress(p.found || 0, [], p);
          })
        : null;
      try {
        files = (await d.scanComputer()) || [];
      } finally {
        if (typeof stop === 'function') stop();
      }
    } else {
      files = (await d.listMusic()) || [];
    }
    const tracks = files.map((f) => desktopFileToTrack(f, d.fileUrl));
    if (onProgress && tracks.length > 0) onProgress(tracks.length, tracks);
    return { success: true, tracks, platformScan: 'desktop', kinds: ['local-desk-'] };
  } catch (err) {
    return { success: false, tracks: [], platformScan: 'desktop', error: (err && err.message) || 'Could not look for songs on this computer' };
  }
}
