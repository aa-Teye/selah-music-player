import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createServer, HOST } from '../server.js';
import { Settings, findSongs, addDetails, isInside } from '../music.js';

let tmp;
let web;
let music;
let secret;
let server;
let port;

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'selah-desktop-'));
  web = path.join(tmp, 'web');
  music = path.join(tmp, 'My Music');
  secret = path.join(tmp, 'Private');
  fs.mkdirSync(path.join(web, '_expo'), { recursive: true });
  fs.mkdirSync(path.join(music, 'Worship #1'), { recursive: true });
  fs.mkdirSync(path.join(music, '.hidden'), { recursive: true });
  fs.mkdirSync(secret, { recursive: true });
  fs.writeFileSync(path.join(web, 'index.html'), '<html>Selah</html>');
  fs.writeFileSync(path.join(web, '_expo', 'app.js'), 'console.log(1)');
  fs.writeFileSync(path.join(music, 'Worship #1', 'Joe Mettle - Bo Noo Ni.mp3'), Buffer.from('0123456789'));
  fs.writeFileSync(path.join(music, 'cover.jpg'), 'not a song');
  fs.writeFileSync(path.join(music, 'old.wma'), 'cannot play');
  fs.writeFileSync(path.join(music, '.hidden', 'skip.mp3'), 'hidden');
  fs.writeFileSync(path.join(secret, 'diary.mp3'), 'private');

  const settings = new Settings(path.join(tmp, 'settings.json'));
  settings.addFolder(music);
  server = createServer({ webDir: web, isMusicAllowed: (f) => settings.allows(f), port: 0 });
  await new Promise((resolve) => server.listen(0, HOST, resolve));
  port = server.address().port;
  // the server checks the address it was made for; tests use a free port instead
  server.close();
  server = createServer({ webDir: web, isMusicAllowed: (f) => settings.allows(f), port });
  await new Promise((resolve) => server.listen(port, HOST, resolve));
});

after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const get = (p, headers = {}) => fetch(`http://${HOST}:${port}${p}`, { headers });
const song = (file) => `/music/${encodeURIComponent(path.basename(file))}?path=${encodeURIComponent(file)}`;

test('serves Selah itself; unknown addresses open the start page', async () => {
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.equal(await home.text(), '<html>Selah</html>');
  assert.equal((await get('/_expo/app.js')).headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(await (await get('/some/page')).text(), '<html>Selah</html>');
  // no way out of the web folder
  assert.equal(await (await get('/..%2F..%2Fsettings.json')).text(), '<html>Selah</html>');
});

test('plays a song from your music folder, and lets the player skip around in it', async () => {
  const file = path.join(music, 'Worship #1', 'Joe Mettle - Bo Noo Ni.mp3');
  const whole = await get(song(file));
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'audio/mpeg');
  assert.equal(await whole.text(), '0123456789');

  const part = await get(song(file), { range: 'bytes=2-5' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(await part.text(), '2345');

  const end = await get(song(file), { range: 'bytes=7-' });
  assert.equal(await end.text(), '789');
  assert.equal((await get(song(file), { range: 'bytes=50-' })).status, 416);
});

test('never gives out files outside your music folders, or files that are not songs', async () => {
  assert.equal((await get(song(path.join(secret, 'diary.mp3')))).status, 403);
  assert.equal((await get(song(path.join(music, '..', 'Private', 'diary.mp3')))).status, 403);
  assert.equal((await get(song(path.join(music, 'cover.jpg')))).status, 403);
  assert.equal((await get(song(path.join(tmp, 'settings.json')))).status, 403);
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

test('finds playable songs in your folders and skips hidden folders and other files', () => {
  const found = findSongs([music]);
  assert.deepEqual(found.map((s) => s.name), ['Joe Mettle - Bo Noo Ni.mp3']);
  assert.equal(found[0].folder, 'Worship #1');
  assert.equal(found[0].size, 10);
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
  const songs = findSongs([music]);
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
