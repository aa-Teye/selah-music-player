// The built-in converter: songs in formats the app cannot play as they are (WMA, APE, AIFF,
// DSD, WavPack, ...) are turned into FLAC the first time they play, using FFmpeg
// (free software, GPL; see THIRD_PARTY_NOTICES.md). FLAC is lossless (no extra quality
// lost) and quick to make: about 2 seconds for a 5-minute song. The converted copy is kept in
// the app's own folder, so the song starts at once the next time. Your original file is never changed.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Where FFmpeg is inside the app (outside app.asar, because programs cannot run from inside it) */
export function ffmpegPath(appDir, platform = process.platform) {
  if (process.env.SELAH_FFMPEG) return process.env.SELAH_FFMPEG;
  const file = path.join(appDir, 'node_modules', 'ffmpeg-static', platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  return file.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

// Very high sample rates (DSD) are brought down to one the player handles
const HIGH_RATE = ['.dsf', '.dff'];

export class Converter {
  constructor({ ffmpeg, cacheDir, maxBytes = 4 * 1024 * 1024 * 1024 }) {
    this.ffmpeg = ffmpeg;
    this.cacheDir = cacheDir;
    this.maxBytes = maxBytes;
    this.running = new Map();
  }

  get available() {
    try {
      return Boolean(this.ffmpeg) && fs.existsSync(this.ffmpeg);
    } catch {
      return false;
    }
  }

  /** The converted copy for this song (made now, or found from an earlier play) */
  async convert(file) {
    const stat = await fs.promises.stat(file);
    const key = crypto.createHash('sha1').update(`${path.resolve(file)}|${stat.size}|${Math.round(stat.mtimeMs)}`).digest('hex');
    const out = path.join(this.cacheDir, `${key}.flac`);
    if (fs.existsSync(out)) {
      const now = new Date();
      try {
        fs.utimesSync(out, now, now); // recently played copies are kept longest
      } catch {}
      return out;
    }
    // the same song asked twice at once is converted once
    if (this.running.has(out)) return this.running.get(out);
    const job = this.run(file, out).finally(() => this.running.delete(out));
    this.running.set(out, job);
    return job;
  }

  run(file, out) {
    return new Promise((resolve, reject) => {
      fs.mkdirSync(this.cacheDir, { recursive: true });
      const part = out.replace(/\.flac$/, '.part.flac');
      const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vn', '-map', '0:a:0'];
      if (HIGH_RATE.includes(path.extname(file).toLowerCase())) args.push('-ar', '48000');
      args.push('-c:a', 'flac', '-compression_level', '1', part);
      let proc;
      try {
        proc = spawn(this.ffmpeg, args, { windowsHide: true });
      } catch (err) {
        reject(err);
        return;
      }
      let errors = '';
      proc.stderr.on('data', (d) => {
        if (errors.length < 2000) errors += d;
      });
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(part)) {
          try {
            fs.renameSync(part, out);
          } catch (err) {
            reject(err);
            return;
          }
          this.prune();
          resolve(out);
        } else {
          try {
            fs.unlinkSync(part);
          } catch {}
          reject(new Error(errors.trim() || `The converter stopped (${code})`));
        }
      });
    });
  }

  /** Keeps the converted copies under maxBytes (the oldest-played go first) */
  prune() {
    let files;
    try {
      files = fs
        .readdirSync(this.cacheDir)
        .filter((n) => n.endsWith('.flac') && !n.endsWith('.part.flac'))
        .map((n) => {
          const p = path.join(this.cacheDir, n);
          const s = fs.statSync(p);
          return { p, size: s.size, time: s.mtimeMs };
        });
    } catch {
      return;
    }
    let total = files.reduce((t, f) => t + f.size, 0);
    files.sort((a, b) => a.time - b.time);
    for (const f of files) {
      if (total <= this.maxBytes) break;
      try {
        fs.unlinkSync(f.p);
        total -= f.size;
      } catch {}
    }
  }
}
