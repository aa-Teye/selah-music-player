// Selah's main sections: the bottom tabs on phones and the sidebar on computers use the same list
export const NAV_TABS = [
  { id: 'home', label: 'Home', icon: 'home-sharp' },
  { id: 'player', label: 'Player', icon: 'disc-outline' },
  { id: 'youtube', label: 'YouTube', icon: 'play-circle' },
  { id: 'library', label: 'My Songs', icon: 'musical-notes' },
  { id: 'playlists', label: 'Playlists', icon: 'albums-outline' }
];

// Computer layout: windows at least this wide get the menu on the left (this wide) instead of bottom tabs
export const WIDE_MIN_WIDTH = 900;
export const SIDE_NAV_WIDTH = 232;
