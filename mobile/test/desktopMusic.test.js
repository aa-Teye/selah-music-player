import { desktopFileToTrack, scanDesktopMusic, isDesktopApp, chooseMusicFolder, desktopPlatform } from '../src/services/desktopMusic';
import { unsupportedFormat } from '../src/services/scannerService';

const fileUrl = (p, convert) => `http://127.0.0.1:47321/music?path=${encodeURIComponent(p)}${convert ? '&convert=1' : ''}`;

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
  expect(t.converted).toBeUndefined();
  // details read from inside the file win over the file name
  const tagged = desktopFileToTrack({ path: 'C:\\Music\\track01.mp3', name: 'track01.mp3', title: 'Way Maker', artist: 'Sinach' }, fileUrl);
  expect(tagged.title).toBe('Way Maker');
  expect(tagged.artist).toBe('Sinach');
});

test('a rare format plays through the built-in converter instead of "format not supported"', () => {
  const wma = desktopFileToTrack({ path: 'D:\\Old Songs\\Amazing Grace.wma', name: 'Amazing Grace.wma', convert: true }, fileUrl);
  expect(wma.converted).toBe(true);
  expect(wma.uri).toContain('&convert=1');
  expect(unsupportedFormat(wma)).toBe(null);
});

test('the website has no computer helper: no songs, nothing removed', async () => {
  expect(isDesktopApp()).toBe(false);
  expect(desktopPlatform()).toBe('');
  expect(await chooseMusicFolder()).toBe(null);
  const res = await scanDesktopMusic();
  expect(res).toEqual({ success: true, tracks: [], platformScan: 'website', kinds: ['local-desk-'] });
});

function fakeComputer({ scanned }) {
  let progressListener = null;
  const songs = [
    { path: '/m/a.mp3', name: 'Hillsong - Oceans.mp3', folder: 'm' },
    { path: '/m/b.ape', name: 'b.ape', title: 'Amazing Grace', folder: 'm', convert: true }
  ];
  const d = {
    platform: 'darwin',
    hasScanned: jest.fn(async () => scanned),
    listMusic: jest.fn(async () => songs.slice(0, 1)),
    scanComputer: jest.fn(async () => {
      progressListener({ step: 'search', folders: 120, files: 900, found: 1 });
      progressListener({ step: 'search', folders: 300, files: 2400, found: 2 });
      return songs;
    }),
    onScanProgress: jest.fn((cb) => {
      progressListener = cb;
      return jest.fn();
    }),
    fileUrl
  };
  global.window.selahDesktop = d;
  return d;
}

test('the first time, the computer app scans the whole computer and shows progress', async () => {
  const d = fakeComputer({ scanned: false });
  expect(isDesktopApp()).toBe(true);
  expect(desktopPlatform()).toBe('darwin');
  const progress = jest.fn();
  const res = await scanDesktopMusic({ onProgress: progress });
  expect(d.scanComputer).toHaveBeenCalled();
  expect(d.listMusic).not.toHaveBeenCalled();
  expect(progress).toHaveBeenCalledWith(1, [], expect.objectContaining({ folders: 120 }));
  expect(progress).toHaveBeenCalledWith(2, res.tracks);
  expect(res.success).toBe(true);
  expect(res.kinds).toEqual(['local-desk-']);
  expect(res.tracks.map((t) => t.title)).toEqual(['Oceans', 'Amazing Grace']);
  expect(res.tracks[1].converted).toBe(true);
  // the progress listener is removed when the scan ends
  expect(d.onScanProgress.mock.results[0].value).toHaveBeenCalled();
});

test('after that, opening Selah is a quick check; "Rescan" scans the whole computer again', async () => {
  const d = fakeComputer({ scanned: true });
  const quick = await scanDesktopMusic();
  expect(d.listMusic).toHaveBeenCalled();
  expect(d.scanComputer).not.toHaveBeenCalled();
  expect(quick.tracks).toHaveLength(1);

  const full = await scanDesktopMusic({ full: true });
  expect(d.scanComputer).toHaveBeenCalledTimes(1);
  expect(full.tracks).toHaveLength(2);
});

test('a scan that fails says so instead of emptying My Songs', async () => {
  const d = fakeComputer({ scanned: true });
  d.listMusic.mockRejectedValueOnce(new Error('disk went away'));
  const res = await scanDesktopMusic();
  expect(res.success).toBe(false);
  expect(res.error).toBe('disk went away');
});
