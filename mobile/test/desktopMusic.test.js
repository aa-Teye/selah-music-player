import { desktopFileToTrack, scanDesktopMusic, isDesktopApp, chooseMusicFolder } from '../src/services/desktopMusic';

const fileUrl = (p) => `http://127.0.0.1:47321/music?path=${encodeURIComponent(p)}`;

afterEach(() => {
  delete global.window.selahDesktop;
});

test('a song file on the computer becomes a Selah song that plays from its own place', () => {
  const t = desktopFileToTrack(
    { path: '/Users/ama/Music/Joe Mettle - Bo Noo Ni.mp3', name: 'Joe Mettle - Bo Noo Ni.mp3', folder: 'Music', duration: 245.6 },
    fileUrl
  );
  expect(t.id).toBe('local-desk-/Users/ama/Music/Joe Mettle - Bo Noo Ni.mp3');
  expect(t.title).toBe('Bo Noo Ni');
  expect(t.artist).toBe('Joe Mettle');
  expect(t.duration).toBe(246);
  expect(t.uri).toBe(fileUrl('/Users/ama/Music/Joe Mettle - Bo Noo Ni.mp3'));
  // details read from inside the file win over the file name
  const tagged = desktopFileToTrack({ path: 'C:\\Music\\track01.mp3', name: 'track01.mp3', title: 'Way Maker', artist: 'Sinach' }, fileUrl);
  expect(tagged.title).toBe('Way Maker');
  expect(tagged.artist).toBe('Sinach');
});

test('the website has no computer helper: no music folders, nothing removed', async () => {
  expect(isDesktopApp()).toBe(false);
  expect(await chooseMusicFolder()).toBe(null);
  const res = await scanDesktopMusic();
  expect(res).toEqual({ success: true, tracks: [], platformScan: 'website', kinds: ['local-desk-'] });
});

test('the computer app lists the songs in your music folders', async () => {
  const listMusic = jest.fn(async () => [
    { path: '/m/a.mp3', name: 'Hillsong - Oceans.mp3', folder: 'm' },
    { path: '/m/b.flac', name: 'b.flac', title: 'Amazing Grace', folder: 'm' }
  ]);
  global.window.selahDesktop = {
    getMusicFolders: jest.fn(async () => []),
    chooseMusicFolder: jest.fn(async () => '/m'),
    listMusic,
    fileUrl
  };
  expect(isDesktopApp()).toBe(true);

  // no folder chosen yet
  const empty = await scanDesktopMusic();
  expect(empty.noFolder).toBe(true);
  expect(listMusic).not.toHaveBeenCalled();

  global.window.selahDesktop.getMusicFolders = jest.fn(async () => ['/m']);
  const progress = jest.fn();
  const res = await scanDesktopMusic({ onProgress: progress });
  expect(res.success).toBe(true);
  expect(res.kinds).toEqual(['local-desk-']);
  expect(res.tracks.map((t) => t.title)).toEqual(['Oceans', 'Amazing Grace']);
  expect(progress).toHaveBeenCalledWith(2, res.tracks);
});
