import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, HOST } from '../server.js';
import { Settings, Library, findSongs, scanComputer, computerRoots, addDetails, finishSongs, isInside, MIN_BYTES } from '../music.js';
import { Converter, ffmpegPath } from '../convert.js';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let tmp;
let web;
let music;
let secret;
let elsewhere;
let server;
let port;
let converted;
let convertWorks = true;

// A "song": big enough not to count as a beep, starting with 0123456789
const SONG = Buffer.concat([Buffer.from('0123456789'), Buffer.alloc(MIN_BYTES + 1000)]);
const write = (file, data = SONG) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
};

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'selah-desktop-'));
  web = path.join(tmp, 'web');
  music = path.join(tmp, 'My Music');
  secret = path.join(tmp, 'Private');
  elsewhere = path.join(tmp, 'Old Drive', 'Songs');
  write(path.join(web, 'index.html'), '<html>Selah</html>');
  write(path.join(web, '_expo', 'app.js'), 'console.log(1)');
  write(path.join(music, 'Worship #1', 'Joe Mettle - Bo Noo Ni.mp3'));
  write(path.join(music, 'old.wma'));
  write(path.join(music, 'beep.mp3'), Buffer.alloc(1000)); // too small: a sound effect
  write(path.join(music, 'cover.jpg'), 'not a song');
  write(path.join(music, 'tune.mid')); // MIDI cannot be played
  write(path.join(music, '.hidden', 'skip.mp3'));
  write(path.join(music, 'Ringtones', 'ring.mp3'));
  write(path.join(music, 'WhatsApp Voice Notes', 'note.opus'));
  write(path.join(music, 'PTT-20251201-WA0001.opus'));
  write(path.join(music, 'Some Game.app', 'Contents', 'theme.mp3'));
  write(path.join(music, 'node_modules', 'pkg', 'sound.mp3'));
  write(path.join(music, 'Library', 'Sounds', 'system.mp3'));
  write(path.join(secret, 'diary.mp3'));
  write(path.join(elsewhere, 'Hymn.flac'));
  // a link back to the top must not make the scan go round in circles
  try {
    fs.symlinkSync(music, path.join(music, 'loop'), 'dir');
  } catch {}
  converted = path.join(tmp, 'copy.m4a');
  write(converted);

  const settings = new Settings(path.join(tmp, 'settings.json'));
  settings.addFolder(music);
  const library = new Library(path.join(tmp, 'library.json'));
  library.add([path.join(elsewhere, 'Hymn.flac')]); // found by a scan, outside your folders
  const options = (p) => ({
    webDir: web,
    isMusicAllowed: (f) => settings.allows(f) || library.has(f),
    convert: async (f) => {
      if (!convertWorks) throw new Error('broken');
      return f.endsWith('.wma') ? converted : f;
    },
    port: p
  });
  server = createServer(options(0));
  await new Promise((resolve) => server.listen(0, HOST, resolve));
  port = server.address().port;
  // the server checks the address it was made for; tests use a free port instead
  server.close();
  server = createServer(options(port));
  await new Promise((resolve) => server.listen(port, HOST, resolve));
});

after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const get = (p, headers = {}) => fetch(`http://${HOST}:${port}${p}`, { headers });
const song = (file, convert) => `/music/${encodeURIComponent(path.basename(file))}?path=${encodeURIComponent(file)}${convert ? '&convert=1' : ''}`;

test('serves Selah itself; unknown addresses open the start page', async () => {
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.equal(await home.text(), '<html>Selah</html>');
  assert.equal((await get('/_expo/app.js')).headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(await (await get('/some/page')).text(), '<html>Selah</html>');
  // no way out of the web folder
  assert.equal(await (await get('/..%2F..%2Fsettings.json')).text(), '<html>Selah</html>');
});

test('plays a song, and lets the player skip around in it', async () => {
  const file = path.join(music, 'Worship #1', 'Joe Mettle - Bo Noo Ni.mp3');
  const whole = await get(song(file));
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'audio/mpeg');
  assert.equal(Number(whole.headers.get('content-length')), SONG.length);
  await whole.arrayBuffer();

  const part = await get(song(file), { range: 'bytes=2-5' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 2-5/${SONG.length}`);
  assert.equal(await part.text(), '2345');
  assert.equal((await get(song(file), { range: `bytes=${SONG.length + 10}-` })).status, 416);
});

test('plays songs found by the computer scan, even outside your folders', async () => {
  const res = await get(song(path.join(elsewhere, 'Hymn.flac')));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'audio/flac');
  await res.arrayBuffer();
});

test('never gives out files that are not your songs', async () => {
  assert.equal((await get(song(path.join(secret, 'diary.mp3')))).status, 403);
  assert.equal((await get(song(path.join(music, '..', 'Private', 'diary.mp3')))).status, 403);
  assert.equal((await get(song(path.join(music, 'cover.jpg')))).status, 403);
  assert.equal((await get(song(path.join(tmp, 'settings.json')))).status, 403);
  assert.equal((await get(song(path.join(secret, 'diary.mp3'), true))).status, 403);
});

test('a rare format plays through the converter, with skipping; a failed conversion says so', async () => {
  const wma = path.join(music, 'old.wma');
  const res = await get(song(wma, true));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'audio/mp4');
  await res.arrayBuffer();
  const part = await get(song(wma, true), { range: 'bytes=0-3' });
  assert.equal(part.status, 206);
  assert.equal(await part.text(), '0123');
  convertWorks = false;
  assert.equal((await get(song(wma, true))).status, 500);
  convertWorks = true;
});

test('only answers Selah’s own address (another website cannot reach it under a fake name)', async () => {
  const status = (host) =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: HOST, port, path: '/', headers: { host } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end();
    });
  assert.equal(await status(`evil.example:${port}`), 403);
  assert.equal(await status(`${HOST}:${port}`), 200);
});

test('the scan finds songs in every format and skips everything that is not music', async () => {
  const found = await scanComputer([music]);
  assert.deepEqual(found.map((s) => s.name).sort(), ['Joe Mettle - Bo Noo Ni.mp3', 'old.wma']);
  const mp3 = found.find((s) => s.name.endsWith('.mp3'));
  assert.equal(mp3.folder, 'Worship #1');
  assert.equal(mp3.size, SONG.length);
  // without the converter (Mac App Store), rare formats are not listed
  assert.deepEqual((await scanComputer([music], { convert: false })).map((s) => s.name), ['Joe Mettle - Bo Noo Ni.mp3']);
  // the quick check uses the same rules
  assert.equal((await findSongs([music])).length, 2);
});

test('the scan reports its progress and can be stopped', async () => {
  const seen = [];
  await scanComputer([tmp], { onProgress: (p) => seen.push(p) });
  const last = seen[seen.length - 1];
  assert.ok(last.folders >= 5);
  assert.ok(last.files >= 10);
  assert.equal(last.found, 4); // the mp3, the wma, the diary and the hymn
  const stopped = await scanComputer([tmp], { shouldStop: () => true });
  assert.deepEqual(stopped, []);
});

test('the whole computer: your home folder and other drives on a Mac, every drive on Windows', () => {
  const mac = computerRoots({ platform: 'darwin', home: tmp });
  assert.equal(mac[0], tmp);
  assert.ok(Array.isArray(computerRoots({ platform: 'win32' })));
});

test('songs found by a scan are remembered (and only those can be played)', () => {
  const file = path.join(tmp, 'library-test.json');
  const lib = new Library(file);
  assert.equal(lib.scanned, false);
  lib.replace([path.join(music, 'old.wma')]);
  assert.equal(lib.scanned, true);
  assert.equal(lib.has(path.join(music, 'old.wma')), true);
  lib.add([path.join(music, 'Worship #1', 'Joe Mettle - Bo Noo Ni.mp3')]);
  const again = new Library(file);
  assert.equal(again.scanned, true);
  assert.equal(again.paths.length, 2);
  assert.equal(again.has(path.join(secret, 'diary.mp3')), false);
  assert.equal(again.has(path.join(music, 'cover.jpg')), false);
});

test('short sounds are dropped, and rare formats and Apple Lossless are marked for the converter', () => {
  const list = [
    { path: '/m/song.mp3', duration: 240 },
    { path: '/m/jingle.mp3', duration: 6 },
    { path: '/m/old.wma', duration: 200 },
    { path: '/m/lossless.m4a', duration: 300, codec: 'ALAC' },
    { path: '/m/unknown-length.mp3' }
  ];
  const withConverter = finishSongs(list, { canConvert: true });
  assert.deepEqual(withConverter.map((s) => [path.basename(s.path), s.convert]), [
    ['song.mp3', false],
    ['old.wma', true],
    ['lossless.m4a', true],
    ['unknown-length.mp3', false]
  ]);
  const without = finishSongs(list, { canConvert: false });
  assert.deepEqual(without.map((s) => path.basename(s.path)), ['song.mp3', 'lossless.m4a', 'unknown-length.mp3']);
});

test('music folders: added once, a bigger folder replaces the ones inside it, removed on request', () => {
  const s = new Settings(path.join(tmp, 'folders.json'));
  assert.equal(s.addFolder(path.join(music, 'Worship #1')), true);
  assert.equal(s.addFolder(path.join(music, 'Worship #1')), false);
  assert.equal(s.addFolder(music), true);
  assert.deepEqual(s.folders, [path.resolve(music)]);
  // remembered after the app restarts
  assert.deepEqual(new Settings(path.join(tmp, 'folders.json')).folders, [path.resolve(music)]);
  assert.equal(s.removeFolder(path.resolve(music)), true);
  assert.deepEqual(s.folders, []);
  assert.equal(isInside('/a/b', '/a/bc/song.mp3'), false);
  assert.equal(isInside('/a/b', '/a/b/c/song.mp3'), true);
});

test('the window remembers its place and size; damaged settings are ignored', () => {
  const file = path.join(tmp, 'window.json');
  const s = new Settings(file);
  assert.equal(s.windowState, null);
  s.saveWindowState({ x: 40, y: 60, width: 1300, height: 860, maximized: false });
  assert.deepEqual(new Settings(file).windowState, { x: 40, y: 60, width: 1300, height: 860, maximized: false });
  fs.writeFileSync(file, '{ not json');
  assert.equal(new Settings(file).windowState, null);
  assert.deepEqual(new Settings(file).folders, []);
});

test('song details are read once and remembered until the file changes', async () => {
  const cacheFile = path.join(tmp, 'details.json');
  const songs = (await scanComputer([music])).filter((s) => s.name.endsWith('.mp3'));
  let reads = 0;
  const readTags = async () => {
    reads++;
    return { title: 'Bo Noo Ni', artist: 'Joe Mettle', duration: 245.4 };
  };
  const first = await addDetails(songs, { cacheFile, readTags });
  assert.equal(first[0].title, 'Bo Noo Ni');
  assert.equal(first[0].duration, 245.4);
  await addDetails(songs, { cacheFile, readTags });
  assert.equal(reads, 1);
  // the file changed: read again
  await addDetails([{ ...songs[0], size: 99 }], { cacheFile, readTags });
  assert.equal(reads, 2);
  // a song that cannot be read still shows (with its file name)
  const broken = await addDetails([{ ...songs[0], path: '/x.mp3' }], { cacheFile, readTags: async () => { throw new Error('bad'); } });
  assert.equal(broken[0].name, 'Joe Mettle - Bo Noo Ni.mp3');
});

// ── The real converter (FFmpeg) ─────────────────────────────────────────────
const ffmpeg = ffmpegPath(desktopDir);
const haveFfmpeg = fs.existsSync(ffmpeg);

/** A real 3-second WAV tone */
function toneWav(file) {
  const rate = 8000;
  const samples = rate * 3;
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) data.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / rate)), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  write(file, Buffer.concat([head, data]));
}

test('the converter turns a rare format into a song the app can play, once', { skip: !haveFfmpeg && 'FFmpeg is not installed here' }, async () => {
  const wav = path.join(tmp, 'tone.wav');
  toneWav(wav);
  // make real rare-format files from it (AIFF and WMA)
  const aiff = path.join(tmp, 'Rare', 'tone.aiff');
  const wma = path.join(tmp, 'Rare', 'tone.wma');
  fs.mkdirSync(path.dirname(aiff), { recursive: true });
  assert.equal(spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', wav, aiff]).status, 0);
  assert.equal(spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', wav, '-c:a', 'wmav2', wma]).status, 0);

  const conv = new Converter({ ffmpeg, cacheDir: path.join(tmp, 'converted') });
  assert.equal(conv.available, true);
  let runs = 0;
  const realRun = conv.run.bind(conv);
  conv.run = (...args) => {
    runs++;
    return realRun(...args);
  };
  // asked twice at the same time: converted once
  const [a, b] = await Promise.all([conv.convert(aiff), conv.convert(aiff)]);
  assert.equal(a, b);
  assert.equal(runs, 1);
  const bytes = fs.readFileSync(a);
  assert.equal(bytes.subarray(4, 8).toString(), 'ftyp'); // a real .m4a (AAC) file
  // played again: the copy is used, no converting
  assert.equal(await conv.convert(aiff), a);
  assert.equal(runs, 1);
  // WMA too
  const fromWma = await conv.convert(wma);
  assert.equal(fs.readFileSync(fromWma).subarray(4, 8).toString(), 'ftyp');
  // the original files are never changed
  assert.ok(fs.existsSync(aiff) && fs.existsSync(wma));
});

test('a damaged file gives a clear error and leaves nothing half-made', { skip: !haveFfmpeg && 'FFmpeg is not installed here' }, async () => {
  const bad = path.join(tmp, 'Rare', 'broken.ape');
  write(bad, Buffer.from('this is not really an APE file'));
  const conv = new Converter({ ffmpeg, cacheDir: path.join(tmp, 'converted-bad') });
  await assert.rejects(conv.convert(bad));
  const left = fs.existsSync(conv.cacheDir) ? fs.readdirSync(conv.cacheDir) : [];
  assert.deepEqual(left, []);
});

test('old converted copies are removed to save space (the least recently played first)', () => {
  const dir = path.join(tmp, 'converted-prune');
  fs.mkdirSync(dir, { recursive: true });
  const old = path.join(dir, 'old.m4a');
  const recent = path.join(dir, 'recent.m4a');
  write(old, Buffer.alloc(600));
  write(recent, Buffer.alloc(600));
  const past = new Date(Date.now() - 60 * 60 * 1000);
  fs.utimesSync(old, past, past);
  new Converter({ ffmpeg: null, cacheDir: dir, maxBytes: 1000 }).prune();
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.existsSync(recent), true);
  assert.equal(new Converter({ ffmpeg: null, cacheDir: dir }).available, false);
});
