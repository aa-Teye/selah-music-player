// The small web server inside the Selah computer app.
// It only answers this computer (127.0.0.1) and serves two things:
//   /music/<name>?path=...  one of your songs (with seeking); &convert=1 plays a rare
//                            format through the built-in converter
//   everything else  Selah itself (the web build in ./web)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

export const HOST = '127.0.0.1';
export const PORT = 47321;
export const ORIGIN = `http://${HOST}:${PORT}`;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.m4b': 'audio/mp4',
  '.mp4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
  '.wave': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.weba': 'audio/webm',
  '.webm': 'audio/webm'
};

export const typeOf = (file) => TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';

/** Sends a file, or the part the player asked for (Range: bytes=start-end) so you can skip around in a song */
function sendFile(req, res, file, { cache = 'no-cache' } = {}) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    res.writeHead(404).end('Not found');
    return;
  }
  if (!stat.isFile()) {
    res.writeHead(404).end('Not found');
    return;
  }
  const headers = { 'content-type': typeOf(file), 'accept-ranges': 'bytes', 'cache-control': cache };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
    let end = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
    end = Math.min(end, stat.size - 1);
    if (start > end || start >= stat.size) {
      res.writeHead(416, { 'content-range': `bytes */${stat.size}` }).end();
      return;
    }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${stat.size}`, 'content-length': end - start + 1 });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'content-length': stat.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

/**
 * Starts the server. isMusicAllowed(file) says whether a song may be played (only songs
 * Selah found on this computer or in your folders). convert(file) gives the converted
 * copy of a rare format (or is missing when there is no converter).
 */
export function createServer({ webDir, isMusicAllowed, convert, port = PORT }) {
  const root = path.resolve(webDir);
  return http.createServer((req, res) => {
    // Only Selah's own address: stops other websites from reaching this server through a fake name
    if (req.headers.host !== `${HOST}:${port}`) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end('Not allowed');
      return;
    }
    const url = new URL(req.url, `http://${HOST}:${port}`);

    // /music/<file name>?path=<full path>: the name at the end shows the song's type (…/Song.mp3)
    if (url.pathname === '/music' || url.pathname.startsWith('/music/')) {
      const file = path.resolve(url.searchParams.get('path') || '');
      if (!isMusicAllowed(file)) {
        res.writeHead(403).end('Not one of your songs');
        return;
      }
      if (url.searchParams.get('convert') === '1') {
        if (!convert) {
          res.writeHead(415).end('This format cannot be played here');
          return;
        }
        convert(file)
          .then((copy) => sendFile(req, res, copy))
          .catch(() => {
            if (!res.headersSent) res.writeHead(500).end('Could not convert this song');
          });
        return;
      }
      sendFile(req, res, file);
      return;
    }

    // Selah itself; any other address opens Selah's start page
    let wanted;
    try {
      wanted = decodeURIComponent(url.pathname);
    } catch {
      wanted = '/';
    }
    const file = path.resolve(root, `.${wanted}`);
    const inside = file === root || file.startsWith(root + path.sep);
    const exists = inside && fs.existsSync(file) && fs.statSync(file).isFile();
    if (exists) {
      // built files have a fingerprint in their name, so they can be kept a long time
      const longCache = /\/_expo\/|\/assets\//.test(wanted);
      sendFile(req, res, file, { cache: longCache ? 'public, max-age=31536000, immutable' : 'no-cache' });
    } else {
      sendFile(req, res, path.join(root, 'index.html'));
    }
  });
}
