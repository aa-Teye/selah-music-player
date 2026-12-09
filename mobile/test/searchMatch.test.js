import { normalize, searchTracks } from '../src/services/searchMatch';

const songs = [
  { id: '1', title: 'Goodness of God', artist: 'Bethel Music' },
  { id: '2', title: 'Odo Yewu', artist: 'Joe Mettle' },
  { id: '3', title: 'Halo', artist: 'Beyoncé' },
  { id: '4', title: 'You Are Good', artist: 'MercyMe', album: 'Welcome to the New' },
  { id: '5', title: 'Good Good Father', artist: 'Chris Tomlin' },
  { id: '6', title: 'Imela (Live)', artist: 'Nathaniel Bassey', folder: 'Worship' }
];
const ids = (q) => searchTracks(songs, q).map((s) => s.id);

test('normalize drops capitals, accents and marks', () => {
  expect(normalize('  Beyoncé — HALO (Live)!  ')).toBe('beyonce halo live');
  expect(normalize(null)).toBe('');
});

test('every letter counts: partial names and any case', () => {
  expect(ids('ODO')).toEqual(['2']);
  expect(ids('goodn')).toEqual(['1']);
  expect(ids('imel')).toEqual(['6']);
});

test('words in any order, extra spaces and marks do not matter', () => {
  expect(ids('god goodness')).toEqual(['1']);
  expect(ids('  goodness   of-god ')).toEqual(['1']);
  expect(ids('yewu odo')).toEqual(['2']);
});

test('accents and a missing or extra space still find the song', () => {
  expect(ids('beyonce')).toEqual(['3']);
  expect(ids('mercy me')).toEqual(['4']);
  expect(ids('mercyme')).toEqual(['4']);
  expect(ids('joemettle')).toEqual(['2']);
});

test('finds by artist, album and folder too', () => {
  expect(ids('bassey')).toEqual(['6']);
  expect(ids('welcome new')).toEqual(['4']);
  expect(ids('worship')).toEqual(['6']);
});

test('best match first, and no match gives nothing', () => {
  expect(ids('good')).toEqual(['1', '5', '4']); // songs starting with "good" first, then the rest
  expect(ids('zzzz')).toEqual([]);
});

test('an empty search keeps every song in order', () => {
  expect(searchTracks(songs, '')).toBe(songs);
  expect(searchTracks(songs, '  ')).toBe(songs);
  expect(searchTracks(null, 'a')).toEqual([]);
});
