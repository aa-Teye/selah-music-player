// Song search that forgives how people type: capitals, accents, dashes and other marks,
// extra spaces, words in any order, and a missing or extra space ("mercyme" finds "Mercy Me").

// "Beyoncé — Halo (Live)!" -> "beyonce halo live"
export function normalize(text) {
  return String(text == null ? '' : text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // accents
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ') // anything that is not a letter or number becomes a space
    .trim()
    .replace(/\s+/g, ' ');
}

const FIELDS = ['title', 'artist', 'album', 'folder', 'category'];

// 0 = no match; a higher number is a better match (used to put the best songs first)
export function matchScore(track, query) {
  const q = typeof query === 'string' ? normalize(query) : query;
  if (!q) return 1;
  if (!track) return 0;
  const title = normalize(track.title);
  const artist = normalize(track.artist);
  const all = FIELDS.map((f) => normalize(track[f])).filter(Boolean).join(' ');
  if (!all) return 0;

  const words = q.split(' ');
  const allWordsFound = words.every((w) => all.includes(w));
  const compactFound = all.replace(/ /g, '').includes(q.replace(/ /g, ''));
  if (!allWordsFound && !compactFound) return 0;

  let score = 10;
  if (title === q) score += 100;
  else if (title.startsWith(q)) score += 60;
  else if (` ${title}`.includes(` ${q}`)) score += 40; // the song name has these words, in order
  else if (title.includes(q)) score += 30;
  if (words.every((w) => ` ${title}`.includes(` ${w}`))) score += 15; // every word starts a word in the title
  if (artist.includes(q)) score += 10;
  return score;
}

// Keeps the songs that match, best first (the order stays as it was among equal matches)
export function searchTracks(tracks, query) {
  const list = Array.isArray(tracks) ? tracks : [];
  const q = normalize(query);
  if (!q) return list;
  return list
    .map((track, index) => ({ track, index, score: matchScore(track, q) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.track);
}
