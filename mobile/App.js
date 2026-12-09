import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { StyleSheet, View, Text, StatusBar, Alert, Platform, Modal, AppState, useWindowDimensions, TouchableOpacity, Animated, PanResponder, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createAudioPlayer, setAudioModeAsync, requestNotificationPermissionsAsync } from 'expo-audio';

import TopHeader from './src/components/TopHeader';
import BottomTabs from './src/components/BottomTabs';
import MiniPlayerBar from './src/components/MiniPlayerBar';

import HomeScreen from './src/screens/HomeScreen';
import PlayerScreen from './src/screens/PlayerScreen';
import LocalLibraryScreen from './src/screens/LocalLibraryScreen';
import YouTubeWatchScreen from './src/screens/YouTubeWatchScreen';
import PlaylistsScreen from './src/screens/PlaylistsScreen';
import EqualizerScreen from './src/screens/EqualizerScreen';
import HeaderMenuModal from './src/components/HeaderMenuModal';
import AddToPlaylistModal from './src/components/AddToPlaylistModal';
import SetRingtoneModal from './src/components/SetRingtoneModal';
import AudioTrimmerModal from './src/components/AudioTrimmerModal';
import CarModeModal from './src/components/CarModeModal';
import ListeningStatsModal from './src/components/ListeningStatsModal';
import PrayerBookmarksModal from './src/components/PrayerBookmarksModal';
import EditTagsModal from './src/components/EditTagsModal';
import OnboardingArtistsModal from './src/components/OnboardingArtistsModal';
import DeepScanModal from './src/components/DeepScanModal';

import { MOOD_TAGS } from './src/data/mockData';
import * as SplashScreen from 'expo-splash-screen';
import IntroSplash, { introSettings, hideNativeSplash } from './src/components/IntroSplash';
import LibrariesModal from './src/components/LibrariesModal';
import GuidedTour from './src/components/GuidedTour';
import WhatsNewModal from './src/components/WhatsNewModal';
import { whatsNewToShow, LATEST_WHATS_NEW } from './src/data/whatsNew';
import { artistSearch, artistChannel } from './src/data/discover';
import { mergeGetBack, findGotBack, getBackSearch } from './src/services/getBack';
import { searchTracks } from './src/services/searchMatch';
import { videosDue, checkVideos, applyVideoCheck } from './src/services/savedVideos';
import {
  pipAvailable,
  setVideoPip,
  enterVideoPip,
  isInPip,
  onPipChange,
  onPipAction,
  onPipClosed,
  PIP_PLAY_PAUSE
} from './src/services/pipService';
import {
  dayNumber,
  devotionForDay,
  songOfTheDay,
  refreshReminders,
  setupNotificationDisplay
} from './src/services/dailyService';
import { StorageService } from './src/services/storageService';
import { ScannerService, unsupportedFormat, playableUri, mediaStoreUri } from './src/services/scannerService';
import { isCloudReady, autoBackupIfDue } from './src/services/cloudService';
import { onLoginChange } from './src/services/apiClient';
import { loadAccount } from './src/services/accountService';
import { connectStore, disconnectStore } from './src/services/premiumService';
import AccountModal from './src/components/AccountModal';
import WebAlertHost from './src/components/WebAlertHost';
import SideNav from './src/components/SideNav';
import { WIDE_MIN_WIDTH } from './src/components/navTabs';

// Ringtones, the song cutter and editing a song's details change files on the phone:
// the computer version (website and Windows/Mac app) leaves them out
const PHONE_ONLY = Platform.OS !== 'web';


/** Computer layout: everything to the right of the menu. Phones: no extra box at all. */
function MainColumn({ wide, children }) {
  return wide ? <View style={{ flex: 1, minWidth: 0 }}>{children}</View> : children;
}
import { ThemeProvider, useTheme, useThemedStyles } from './src/theme/ThemeContext';

// Merge a finished scan into a song list: add new songs, drop songs that are gone, refresh moved paths
// kinds = which scanned songs this scan fully covers (only those can be removed as "gone")
// Songs at least this long (sermons, worship sets) remember their own spot
const LONG_TRACK_SECONDS = 600;
// Selah's floating video window: YouTube's rule says a player must be at least 200×200
const FLOATING_VIDEO_SIZE = 200;
const FLOATING_BAR_HEIGHT = 44;
const FLOATING_MARGIN = 12;
const FLOATING_TOP_ROOM = 70; // the floating window stays below the top bar

function mergeScan(prev, foundTracks, kinds = ['local-scan-', 'local-doc-']) {
  const freshById = new Map(foundTracks.map((t) => [t.id, t]));
  const known = new Set(prev.map((t) => t.id));
  const newFound = foundTracks.filter((t) => !known.has(t.id));
  let changed = newFound.length > 0;
  const kept = [];
  prev.forEach((t) => {
    const id = String(t.id);
    const fresh = freshById.get(t.id);
    if (!fresh) {
      if (kinds.some((k) => id.startsWith(k))) {
        changed = true; // no longer on the phone
        return;
      }
      kept.push(t);
      return;
    }
    let next = t;
    if (fresh.uri !== t.uri) next = { ...next, uri: fresh.uri };
    if (fresh.tagsVersion && fresh.tagsVersion !== t.tagsVersion) next = { ...next, tagsVersion: fresh.tagsVersion };
    // details read from inside the file replace guesses from the file name (never your own edits)
    if (fresh.tagged && !t.userEdited) {
      const detailsChanged =
        fresh.title !== t.title ||
        fresh.artist !== t.artist ||
        fresh.album !== t.album ||
        (fresh.duration > 0 && fresh.duration !== t.duration) ||
        fresh.embeddedLyrics !== t.embeddedLyrics;
      if (detailsChanged) {
        next = {
          ...next,
          title: fresh.title,
          artist: fresh.artist,
          album: fresh.album,
          duration: fresh.duration > 0 ? fresh.duration : t.duration,
          embeddedLyrics: fresh.embeddedLyrics,
          tagged: true
        };
      }
    }
    // the song's own cover picture (unless you chose a different one)
    if (fresh.tagged && !t.customCover && (fresh.coverFile !== t.coverFile || fresh.coverUrl !== next.coverUrl)) {
      if (fresh.coverFile || !t.userEdited) {
        next = { ...next, coverFile: fresh.coverFile, coverUrl: fresh.coverUrl };
        if (!fresh.coverFile) delete next.coverFile;
      }
    }
    if (next !== t) changed = true;
    kept.push(next);
  });
  return changed ? [...newFound, ...kept] : prev;
}

// Keep the phone's start screen up until Selah's opening animation takes over from it
SplashScreen.preventAutoHideAsync().catch(() => {});

function SelahApp() {
  const { colors: c, scheme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [showIntro, setShowIntro] = useState(introSettings.enabled);
  const endIntro = useCallback(() => setShowIntro(false), []);
  useEffect(() => {
    if (!introSettings.enabled) hideNativeSplash();
  }, []);
  const [activeTab, setActiveTab] = useState('home');
  const [tracks, setTracks] = useState([]);
  const [localTracks, setLocalTracks] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [playlistModalTrack, setPlaylistModalTrack] = useState(null);
  const [ringtoneModalTrack, setRingtoneModalTrack] = useState(null);
  const [trimmerModalTrack, setTrimmerModalTrack] = useState(null);
  const [isCarModeVisible, setIsCarModeVisible] = useState(false);
  const [isStatsVisible, setIsStatsVisible] = useState(false);
  const [recentTracks, setRecentTracks] = useState([]);
  const [listeningStats, setListeningStats] = useState({ totalSeconds: 0, tracksPlayedCount: 0 });
  const [bookmarks, setBookmarks] = useState([]);
  const [isBookmarksModalVisible, setIsBookmarksModalVisible] = useState(false);
  const [crossfadeSeconds, setCrossfadeSeconds] = useState(0);
  const [isHeaderMenuVisible, setIsHeaderMenuVisible] = useState(false);
  const [isEqVisible, setIsEqVisible] = useState(false);
  const [tagEditTrack, setTagEditTrack] = useState(null);
  const [currentTrack, setCurrentTrack] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentPosition, setCurrentPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState('off'); // 'off' | 'all' | 'one'
  const isRepeat = repeatMode !== 'off';
  const [favorites, setFavorites] = useState([]);
  const [isAccountVisible, setIsAccountVisible] = useState(false);
  // Your Selah account: { user, premium } when logged in, null when not
  const [account, setAccount] = useState(null);
  const handleAccountChange = useCallback((next) => {
    setAccount(next);
    if (next && next.user) connectStore(next.user.id);
    else disconnectStore();
  }, []);

  useEffect(() => {
    if (!isCloudReady()) return undefined;
    loadAccount()
      .then((acc) => handleAccountChange(acc))
      .catch(() => {});
    // the server ended the login (password changed, account deleted on another phone)
    return onLoginChange((loggedIn) => {
      if (!loggedIn) setAccount(null);
    });
  }, [handleAccountChange]);
  const [playerView, setPlayerView] = useState('now'); // 'now' | 'lyrics' | 'queue' | 'library'
  const [scanStatus, setScanStatus] = useState({ state: 'idle', count: 0, latest: '' });
  const [deepScan, setDeepScan] = useState({ visible: false, state: 'idle' });
  const [resumeVideo, setResumeVideo] = useState(null); // { id, at } for YouTube
  const scanningRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMood, setActiveMood] = useState('all');
  const [streakData, setStreakData] = useState({ streakDays: 1 });
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [sleepTimerRemaining, setSleepTimerRemaining] = useState(null);
  const [favoriteArtists, setFavoriteArtists] = useState([]);
  const [isOnboardingVisible, setIsOnboardingVisible] = useState(false);
  // Today's verse: changes every day; "Another verse" moves ahead
  const [today, setToday] = useState(() => dayNumber());
  const todayRef = useRef(today);
  const [devotionOffset, setDevotionOffset] = useState(0);
  const [isLibrariesVisible, setIsLibrariesVisible] = useState(false);
  const [externalSearch, setExternalSearch] = useState(null); // { query, at } from Libraries
  const [songsToGetBack, setSongsToGetBack] = useState([]); // from a restore: not on this phone yet
  const [inPip, setInPip] = useState(false); // Android: shrunk to the small picture-in-picture window
  // A YouTube video playing while you are on another tab shows in Selah's floating window
  // The floating window can be dragged by its bar, so it never hides what is underneath it.
  const floatPos = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const floatLast = useRef({ x: 0, y: 0 });
  const floatPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => floatPos.extractOffset(),
      onPanResponderMove: Animated.event([null, { dx: floatPos.x, dy: floatPos.y }], { useNativeDriver: false }),
      onPanResponderRelease: () => {
        floatPos.flattenOffset();
        const { width, height } = Dimensions.get('window');
        const spot = {
          x: Math.min(FLOATING_MARGIN, Math.max(-(width - FLOATING_VIDEO_SIZE - FLOATING_MARGIN * 2), floatLast.current.x)),
          y: Math.min(FLOATING_MARGIN, Math.max(-(height - FLOATING_VIDEO_SIZE - FLOATING_BAR_HEIGHT - FLOATING_MARGIN - FLOATING_TOP_ROOM), floatLast.current.y))
        };
        floatPos.setValue(spot);
      }
    })
  ).current;
  useEffect(() => {
    const id = floatPos.addListener((v) => { floatLast.current = v; });
    return () => floatPos.removeListener(id);
  }, [floatPos]);

  const showFloatingVideo =
    !inPip &&
    activeTab !== 'youtube' &&
    isPlaying &&
    Boolean(currentTrack && (currentTrack.sourceType === 'youtube' || currentTrack.youtubeId));
  const [tourVisible, setTourVisible] = useState(false);
  const [whatsNew, setWhatsNew] = useState(null);
  const pendingTourRef = useRef(false);
  const startTourAfterOnboarding = useCallback(() => {
    if (!pendingTourRef.current) return;
    pendingTourRef.current = false;
    setTourVisible(true);
  }, []);
  const endTour = useCallback(() => {
    setTourVisible(false);
    StorageService.setFlag('tourDone', true);
  }, []);
  // From the menu (after it has closed: two windows can't open at once on iPhone)
  const openTour = useCallback(() => {
    setActiveTab('home');
    setTimeout(() => setTourVisible(true), 400);
  }, []);
  const openWhatsNew = useCallback(() => {
    setTimeout(() => setWhatsNew(LATEST_WHATS_NEW), 400);
  }, []);
  const storageLoadedRef = useRef(false);
  const keptYouTubeRef = useRef(null);

  const soundRef = useRef(null);
  const statusSubRef = useRef(null);
  const playbackTimer = useRef(null);
  const sleepTimerRef = useRef(null);
  const handleNextTrackRef = useRef(null);
  const handlePlayTrackRef = useRef(null); // lets a song try again through Android's music library
  const repeatModeRef = useRef(repeatMode);
  const isShuffleRef = useRef(isShuffle);
  const crossfadeRef = useRef(0);
  const sleepEndRef = useRef(null);
  const positionRef = useRef(0);
  const listenAccumRef = useRef(0);
  // Play counts for smart playlists: { [trackId]: { n, last } }
  const [playCounts, setPlayCounts] = useState({});
  const playCountsRef = useRef({});
  const songListenRef = useRef({ id: null, secs: 0, counted: false });
  const backupStateRef = useRef({ tracks: [], playlists: [], favorites: [], playCounts: {} });
  const startListenCount = useCallback((id) => {
    songListenRef.current = { id, secs: 0, counted: false };
  }, []);
  const countPlay = useCallback((id) => {
    const prev = playCountsRef.current;
    const next = { ...prev, [id]: { n: ((prev[id] && prev[id].n) || 0) + 1, last: Date.now() } };
    playCountsRef.current = next;
    setPlayCounts(next);
    StorageService.savePlayCounts(next);
  }, []);
  const isPlayingRef = useRef(false);
  const loadWatchdogRef = useRef(null);
  const localTracksRef = useRef([]);
  const deepScanningRef = useRef(false);
  const deepCancelRef = useRef(false);
  const deepProgressRef = useRef(null);
  const rememberDurationRef = useRef(null);
  const currentTrackRef = useRef(null);
  const durationRef = useRef(0);
  const songPositionsRef = useRef({});
  const [songSpots, setSongSpots] = useState({}); // same as songPositionsRef, for the screen

  // Queue: null = play through the whole library; array = custom queue (e.g. a playlist)
  const [queueOverride, setQueueOverride] = useState(null);
  const queue = queueOverride ?? tracks;

  useEffect(() => {
    crossfadeRef.current = crossfadeSeconds;
  }, [crossfadeSeconds]);

  useEffect(() => {
    positionRef.current = currentPosition;
  }, [currentPosition]);

  useEffect(() => {
    localTracksRef.current = localTracks;
  }, [localTracks]);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  // Your songs keep playing with the screen off, in silent mode and in the background
  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix'
    }).catch(() => {});
  }, []);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Count REAL listening time (flush to storage every 30s and when playback stops)
  useEffect(() => {
    if (!isPlaying) return undefined;
    const flush = () => {
      const secs = listenAccumRef.current;
      if (secs > 0) {
        listenAccumRef.current = 0;
        StorageService.addListeningSeconds(secs).then((stats) => {
          if (stats) setListeningStats(stats);
        });
      }
    };
    const timer = setInterval(() => {
      listenAccumRef.current += 1;
      if (listenAccumRef.current >= 30) flush();
      // a song counts as "played" after 30 seconds (or half of a short song)
      const track = currentTrackRef.current;
      if (!track || !track.id) return;
      if (songListenRef.current.id !== track.id) songListenRef.current = { id: track.id, secs: 0, counted: false };
      const listen = songListenRef.current;
      listen.secs += 1;
      if (!listen.counted) {
        const length = durationRef.current || track.duration || 0;
        const needed = length > 0 ? Math.min(30, Math.max(5, length / 2)) : 30;
        if (listen.secs >= needed) {
          listen.counted = true;
          countPlay(track.id);
        }
      }
    }, 1000);
    return () => {
      clearInterval(timer);
      flush();
    };
  }, [isPlaying]);

  // Remember where you are: the last song (for reopening the app) and long songs (sermons, worship sets)
  const saveSpots = useCallback((next) => {
    songPositionsRef.current = next;
    setSongSpots(next);
    StorageService.saveSongPositions(next);
  }, []);

  const rememberSpot = useCallback((track, position, total) => {
    if (!track || !track.id) return;
    StorageService.saveLastPlayed(track, position);
    const length = total || track.duration || 0;
    if (length >= LONG_TRACK_SECONDS) {
      const next = { ...songPositionsRef.current };
      if (position > 30 && position < length - 30) {
        const spot = { position: Math.floor(position), at: Date.now(), length: Math.round(length) };
        if (track.sourceType === 'youtube' || track.youtubeId) {
          // videos aren't in your library, so keep what's needed to show and replay them
          spot.track = {
            id: track.id,
            title: track.title,
            artist: track.artist,
            coverUrl: track.coverUrl,
            youtubeId: track.youtubeId,
            sourceType: 'youtube',
            duration: Math.round(length)
          };
        }
        next[track.id] = spot;
      } else delete next[track.id];
      saveSpots(next);
    }
  }, [saveSpots]);

  // While playing: save every 5 seconds. When paused: save right away.
  useEffect(() => {
    if (!currentTrack?.id) return undefined;
    if (!isPlaying) {
      rememberSpot(currentTrack, positionRef.current, durationRef.current);
      return undefined;
    }
    const timer = setInterval(() => {
      rememberSpot(currentTrackRef.current, positionRef.current, durationRef.current);
    }, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, currentTrack?.id, rememberSpot]);

  // Leaving or closing the app: save the exact spot immediately.
  // Coming back: a new day shows a new verse and song.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background' || next === 'inactive') {
        rememberSpot(currentTrackRef.current, positionRef.current, durationRef.current);
        if (next === 'background') autoBackupIfDue(backupStateRef.current); // only if you turned it on
      } else if (next === 'active') {
        const now = dayNumber();
        if (todayRef.current !== now) {
          todayRef.current = now;
          setToday(now);
          setDevotionOffset(0);
        }
      }
    });
    return () => sub?.remove?.();
  }, [rememberSpot]);

  // Daily reminder: show it even while the app is open, and keep two weeks scheduled ahead
  useEffect(() => {
    setupNotificationDisplay();
    refreshReminders();
  }, []);

  useEffect(() => {
    repeatModeRef.current = repeatMode;
  }, [repeatMode]);

  useEffect(() => {
    isShuffleRef.current = isShuffle;
  }, [isShuffle]);

  // YouTube's rules: saved videos get fresh details before they are 30 days old, and videos that
  // no longer exist are removed. Checked in the background when Selah opens and after a restore.
  const refreshVideoDetails = useCallback((due) => {
    if (!due || due.length === 0) return;
    checkVideos(due)
      .then((result) => {
        if (result) setTracks((prev) => applyVideoCheck(prev, result));
      })
      .catch(() => {});
  }, []);

  // Initialize native audio & Load persistent state
  useEffect(() => {
    async function initApp() {
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          interruptionMode: 'doNotMix'
        }).catch((err) => console.log('AudioMode configuration notice:', err));

        // Request notification permission for lock-screen & shade controls on Android
        if (Platform.OS === 'android') {
          try {
            await requestNotificationPermissionsAsync();
          } catch (notifErr) {
            console.log('Notification permission notice:', notifErr);
          }
        }

        // Load saved favorites, local tracks, streak, playlists, recent tracks, stats, bookmarks & settings
        const [savedFavs, savedLocal, savedStreak, savedPlaylists, savedRecent, savedStats, savedBookmarks, savedSettings, savedHasOnboarded, savedFavArtists] = await Promise.all([
          StorageService.getFavorites(),
          StorageService.getLocalTracks(),
          StorageService.recordDailyStreak(),
          StorageService.getPlaylists(),
          StorageService.getRecentlyPlayed(),
          StorageService.getListeningStats(),
          StorageService.getBookmarks(),
          StorageService.getSettings(),
          StorageService.getHasOnboarded(),
          StorageService.getFavoriteArtists()
        ]);

        // Remove sample/demo content left over from older versions
        const isDemoId = (id) => /^track-\d+$/.test(String(id)) || /^yt-\d$/.test(String(id));
        const isSamplePlaylist = (pl) =>
          (pl.id === 'pl-1' && pl.name === 'Morning Devotions') || (pl.id === 'pl-2' && pl.name === 'Peaceful Worship');

        if (savedFavs) setFavorites(savedFavs.filter((id) => !isDemoId(id)));
        if (savedStreak) setStreakData(savedStreak);
        if (savedPlaylists) {
          const cleanPlaylists = savedPlaylists.filter((pl) => !isSamplePlaylist(pl));
          setPlaylists(cleanPlaylists);
          if (cleanPlaylists.length !== savedPlaylists.length) StorageService.savePlaylists(cleanPlaylists);
        }
        if (savedRecent) {
          // use the library's copy of each song (it has the latest name and cover)
          const libraryById = new Map((savedLocal || []).map((t) => [t.id, t]));
          const cleanRecent = savedRecent
            .filter((t) => t && !isDemoId(t.id))
            .map((t) => libraryById.get(t.id) || t);
          setRecentTracks(cleanRecent);
          if (cleanRecent.length !== savedRecent.length) StorageService.saveRecentlyPlayed(cleanRecent);
        }
        if (savedStats) setListeningStats(savedStats);
        if (savedBookmarks) setBookmarks(savedBookmarks);
        if (savedHasOnboarded === false) {
          setIsOnboardingVisible(true);
          pendingTourRef.current = true; // the guided tour follows the artist picker
        }
        // After an update: what's new (once). A fresh install gets the guided tour instead.
        whatsNewToShow(savedHasOnboarded === false).then((news) => {
          if (news) setWhatsNew(news);
        });
        if (savedFavArtists && savedFavArtists.length > 0) {
          setFavoriteArtists(savedFavArtists);
        }
        if (savedSettings) {
          if (typeof savedSettings.crossfadeSeconds === 'number') setCrossfadeSeconds(savedSettings.crossfadeSeconds);
        }
        if (savedLocal && savedLocal.length > 0) {
          setLocalTracks(savedLocal);
          setTracks((prev) => [...savedLocal, ...prev]);
          setCurrentTrack(savedLocal[0]);
          setDuration(savedLocal[0].duration || 0);
        }
        // YouTube songs you kept, and songs from a restore that are not on this phone yet
        const [savedYouTube, savedGetBack] = [await StorageService.getYouTubeSongs(), await StorageService.getSongsToGetBack()];
        if (savedYouTube.length > 0) {
          setTracks((prev) => {
            const have = new Set(prev.map((t) => t.youtubeId).filter(Boolean));
            return [...prev, ...savedYouTube.filter((t) => t && t.youtubeId && !have.has(t.youtubeId))];
          });
          refreshVideoDetails(videosDue(savedYouTube));
        }
        if (savedGetBack.length > 0) setSongsToGetBack(savedGetBack);
        storageLoadedRef.current = true;

        // Resume the last played track (paused, ready to continue)
        try {
          const savedCounts = (await StorageService.getPlayCounts()) || {};
          playCountsRef.current = { ...savedCounts, ...playCountsRef.current };
          setPlayCounts(playCountsRef.current);
        } catch {}

        try {
          songPositionsRef.current = (await StorageService.getSongPositions()) || {};
          setSongSpots(songPositionsRef.current);
          const last = await StorageService.getLastPlayed();
          if (last?.trackId) {
            const pool = savedLocal || [];
            const isVideo = (t) => t && (t.sourceType === 'youtube' || Boolean(t.youtubeId));
            const lastTrack = pool.find((t) => t.id === last.trackId) || (isVideo(last.track) ? last.track : null);
            if (lastTrack) {
              const spot = Math.floor(last.position || 0);
              setCurrentTrack(lastTrack);
              setDuration(lastTrack.duration || 0);
              setCurrentPosition(spot);
              if (isVideo(lastTrack) && spot > 5) setResumeVideo({ id: lastTrack.youtubeId, at: spot });
            }
          }
        } catch {}

        // Background scan: every song on the phone (Android) / in Selah's folder (iPhone)
        // First time on Android: a detailed scan with the scan screen. After that: a quick refresh.
        const deepScannedBefore = await StorageService.getFlag('deepScanned');
        if (Platform.OS === 'android' && !deepScannedBefore && !(savedLocal && savedLocal.length > 0)) {
          runDeepScan();
        } else {
          runDeviceScan({ knownIds: ScannerService.upToDateIds(savedLocal) });
        }
      } catch (e) {
        console.log('Error initializing app storage:', e);
      }
    }
    initApp();

    return () => {
      if (statusSubRef.current) {
        try {
          statusSubRef.current.remove();
        } catch {}
      }
      if (soundRef.current) {
        try {
          soundRef.current.pause();
          soundRef.current.remove();
        } catch {}
      }
      if (playbackTimer.current) {
        clearInterval(playbackTimer.current);
      }
      if (sleepTimerRef.current) {
        clearInterval(sleepTimerRef.current);
      }
      if (loadWatchdogRef.current) {
        clearTimeout(loadWatchdogRef.current);
      }
    };
  }, []);

  // Smoothly adjust volume: crossfade-style fade in/out at track edges + sleep-timer fade-out
  const applyVolume = useCallback((player, position, total) => {
    if (!player) return;
    let factor = 1;
    const cf = crossfadeRef.current;
    if (cf > 0 && total > cf * 2) {
      const fadeIn = Math.max(0, Math.min(1, (position + 1) / cf));
      const fadeOut = Math.max(0, Math.min(1, (total - position) / cf));
      factor = Math.min(factor, fadeIn, fadeOut);
    }
    if (sleepEndRef.current) {
      const remaining = (sleepEndRef.current - Date.now()) / 1000;
      if (remaining <= 10) factor = Math.min(factor, Math.max(0, remaining / 10));
    }
    try {
      if (player.volume !== factor) player.volume = factor;
    } catch {}
  }, []);

  // Handle Play a Track  (opts: { keepQueue, resumeAt })
  const handlePlayTrack = useCallback(async (track, opts) => {
    if (!track) return;
    const options = opts && typeof opts === 'object' && !opts.nativeEvent ? opts : {};
    let resumeAt = typeof options.resumeAt === 'number' && options.resumeAt > 1 ? options.resumeAt : 0;

    // Keep the spot of the song you are leaving
    const previous = currentTrackRef.current;
    if (previous && previous.id !== track.id) rememberSpot(previous, positionRef.current, durationRef.current);

    // Long songs (sermons, worship sets) continue where you left them
    if (!resumeAt) {
      const saved = songPositionsRef.current[track.id];
      if (saved && saved.position > 30) resumeAt = saved.position;
    }

    const badFormat = unsupportedFormat(track);
    if (badFormat) {
      Alert.alert(
        'Format not supported',
        `"${track.title}" is a .${badFormat} file, which this phone can't play. Convert it to MP3 or M4A to listen in Selah.`
      );
      return;
    }

    // Playing something outside the custom queue returns to the whole library
    if (!options.keepQueue) {
      setQueueOverride((prev) => (prev && prev.some((t) => t.id === track.id) ? prev : null));
    }

    setCurrentTrack(track);
    setIsPlaying(true);
    setCurrentPosition(resumeAt);
    setDuration(track.duration || 0);

    // Record to recently played and count the play (real listening time is tracked separately)
    if (!options._retry) {
      StorageService.addRecentlyPlayed(track).then((updated) => {
        if (updated) setRecentTracks(updated);
      });
      StorageService.recordTrackPlayed().then((stats) => {
        if (stats) setListeningStats(stats);
      });
      startListenCount(track.id);
    }

    // Clean up previous audio player so it stops immediately (e.g. when switching to YouTube or a new track)
    if (statusSubRef.current) {
      try {
        statusSubRef.current.remove();
      } catch {}
      statusSubRef.current = null;
    }

    if (soundRef.current) {
      try {
        soundRef.current.pause();
        soundRef.current.remove();
      } catch {}
      soundRef.current = null;
    }

    if (loadWatchdogRef.current) {
      clearTimeout(loadWatchdogRef.current);
      loadWatchdogRef.current = null;
    }

    // If it's a YouTube track, activate YouTube streaming engine
    if (track.sourceType === 'youtube') {
      setResumeVideo(resumeAt > 0 ? { id: track.youtubeId, at: resumeAt } : null);
      setActiveTab('youtube');
      return;
    }

    // Play immediately if audio source exists (bundled asset or streaming/file URI).
    // File addresses are written safely (names with #, % or ? used to fail); the second try
    // goes through Android's own music library instead.
    const audioSource = track.asset || (options._viaMediaStore ? mediaStoreUri(track) : playableUri(track.uri));
    if (audioSource) {
      try {
        const player = createAudioPlayer(audioSource);
        soundRef.current = player;
        if (typeof player.setPlaybackRate === 'function') {
          player.setPlaybackRate(playbackSpeed);
        }

        // Configure system lock screen and notification shade media controls
        if (typeof player.setActiveForLockScreen === 'function') {
          try {
            player.setActiveForLockScreen(true, {
              title: track.title || 'Worship Track',
              artist: track.artist || 'Selah Music',
              album: track.album || 'Selah Local Audio',
              artworkUrl: track.coverUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=500&q=80'
            });
          } catch (lockErr) {
            console.log('Lock screen activation notice:', lockErr);
          }
        }

        player.play();
        if (resumeAt > 0) {
          try {
            player.seekTo(resumeAt);
          } catch {}
        }

        // If a phone file never opens (moved, deleted or unreadable), say so instead of failing silently
        if (!track.asset && /^(file|content):/i.test(String(track.uri || ''))) {
          loadWatchdogRef.current = setTimeout(() => {
            loadWatchdogRef.current = null;
            if (soundRef.current !== player) return;
            let loaded = false;
            try {
              loaded = Boolean(player.isLoaded || player.playing || player.currentTime > 0);
            } catch {}
            if (loaded) return;
            const secondWay = !options._viaMediaStore && mediaStoreUri(track);
            if (secondWay && handlePlayTrackRef.current) {
              // try once more through Android's music library before giving up
              handlePlayTrackRef.current(track, { keepQueue: true, resumeAt, _retry: true, _viaMediaStore: true });
              return;
            }
            setIsPlaying(false);
            const ext = (String(track.uri || '').split('?')[0].match(/\.([a-z0-9]{1,5})$/i) || [])[1];
            Alert.alert(
              "Can't play this song",
              `"${track.title}"${ext ? ` (.${ext.toLowerCase()})` : ''} could not be opened. It may have been moved or deleted, or the file may be damaged. If other songs play fine, try converting this one to MP3.`
            );
          }, 7000);
        }

        let durationRemembered = false;
        const sub = player.addListener('playbackStatusUpdate', (status) => {
          if (status.isLoaded && loadWatchdogRef.current) {
            clearTimeout(loadWatchdogRef.current);
            loadWatchdogRef.current = null;
          }
          if (status.duration && status.duration > 0) {
            setDuration(Math.floor(status.duration));
            // remember the real length so lists show it next time
            if (!durationRemembered) {
              durationRemembered = true;
              if (Math.abs(status.duration - (track.duration || 0)) > 1.5) {
                rememberDurationRef.current?.(track.id, Math.round(status.duration));
              }
            }
          }
          if (typeof status.currentTime === 'number') {
            setCurrentPosition(Math.floor(status.currentTime));
            applyVolume(player, status.currentTime, status.duration || track.duration || 0);
          }
          if (status.didJustFinish) {
            // finished: a long song starts from the beginning next time
            if (songPositionsRef.current[track.id]) {
              const next = { ...songPositionsRef.current };
              delete next[track.id];
              saveSpots(next);
            }
            if (repeatModeRef.current === 'one') {
              try {
                startListenCount(track.id); // every repeat is a new listen
                player.seekTo(0);
                player.play();
              } catch {
                handleNextTrackRef.current?.();
              }
            } else {
              handleNextTrackRef.current?.({ auto: true });
            }
          }
        });
        statusSubRef.current = sub;
      } catch (err) {
        console.log('Error playing audio sound:', err);
      }
    }
  }, [playbackSpeed, applyVolume, rememberSpot]);

  // Next Track
  const handleNextTrack = useCallback((opts) => {
    if (queue.length === 0) return;
    const keep = { keepQueue: true };
    const auto = Boolean(opts && opts.auto === true); // true when a song finished by itself

    if (isShuffleRef.current || isShuffle) {
      const pool = queue.length > 1 ? queue.filter((t) => t.id !== currentTrack?.id) : queue;
      handlePlayTrack(pool[Math.floor(Math.random() * pool.length)], keep);
      return;
    }

    const currentIdx = queue.findIndex((t) => t.id === currentTrack?.id);
    if (currentIdx !== -1 && currentIdx < queue.length - 1) {
      handlePlayTrack(queue[currentIdx + 1], keep);
    } else if (auto && repeatModeRef.current !== 'all') {
      // End of the list with repeat off: stop instead of starting over
      setIsPlaying(false);
      setCurrentPosition(0);
      if (soundRef.current) {
        try {
          soundRef.current.pause();
          soundRef.current.seekTo(0);
        } catch {}
      }
    } else {
      handlePlayTrack(queue[0], keep);
    }
  }, [queue, isShuffle, currentTrack, handlePlayTrack]);

  useEffect(() => {
    handleNextTrackRef.current = handleNextTrack;
    handlePlayTrackRef.current = handlePlayTrack;
  }, [handleNextTrack, handlePlayTrack]);

  // Previous Track
  const handlePrevTrack = useCallback(() => {
    if (positionRef.current > 4) {
      setCurrentPosition(0);
      if (soundRef.current) {
        try {
          soundRef.current.seekTo(0);
        } catch {}
      }
      return;
    }
    if (queue.length === 0) return;
    const keep = { keepQueue: true };
    const currentIdx = queue.findIndex((t) => t.id === currentTrack?.id);
    if (currentIdx > 0) {
      handlePlayTrack(queue[currentIdx - 1], keep);
    } else {
      handlePlayTrack(queue[queue.length - 1], keep);
    }
  }, [queue, currentTrack, handlePlayTrack]);

  // Toggle Play / Pause
  const handleTogglePlay = useCallback((explicitState) => {
    if (!currentTrack) return;
    const nextState = typeof explicitState === 'boolean' ? explicitState : !isPlaying;

    // Cold start (e.g. after app launch / resume): no player exists yet, so create one
    if (
      nextState &&
      !soundRef.current &&
      currentTrack &&
      currentTrack.sourceType !== 'youtube' &&
      !currentTrack.youtubeId &&
      (currentTrack.asset || currentTrack.uri)
    ) {
      handlePlayTrack(currentTrack, { keepQueue: true, resumeAt: positionRef.current });
      return;
    }

    setIsPlaying(nextState);
    if (nextState) {
      if (soundRef.current && currentTrack?.sourceType !== 'youtube') {
        try {
          soundRef.current.play();
        } catch {}
      }
    } else {
      if (soundRef.current) {
        try {
          soundRef.current.pause();
        } catch {}
      }
    }
  }, [currentTrack, isPlaying, handlePlayTrack]);

  // Interactive Audio Seeking (Scrubber)
  const handleSeek = useCallback((targetSeconds) => {
    setCurrentPosition(targetSeconds);
    if (soundRef.current) {
      try {
        soundRef.current.seekTo(targetSeconds);
      } catch (e) {
        console.log('Error seeking position:', e);
      }
    }
  }, []);

  // Playback Speed Controller
  const handleSetSpeed = (newSpeed) => {
    setPlaybackSpeed(newSpeed);
    if (soundRef.current) {
      try {
        if (typeof soundRef.current.setPlaybackRate === 'function') {
          soundRef.current.setPlaybackRate(newSpeed);
        }
      } catch (e) {
        console.log('Error setting speed:', e);
      }
    }
  };

  // Bedtime Sleep Timer (fades the music out over the last 10 seconds, then pauses)
  const handleSetSleepTimer = (minutes) => {
    if (sleepTimerRef.current) {
      clearInterval(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    sleepEndRef.current = null;
    if (soundRef.current) {
      try {
        soundRef.current.volume = 1;
      } catch {}
    }

    if (!minutes) {
      setSleepTimerRemaining(null);
      return;
    }

    const endAt = Date.now() + minutes * 60 * 1000;
    sleepEndRef.current = endAt;
    setSleepTimerRemaining(minutes * 60);

    sleepTimerRef.current = setInterval(() => {
      const remaining = Math.ceil((endAt - Date.now()) / 1000);
      if (remaining <= 0) {
        clearInterval(sleepTimerRef.current);
        sleepTimerRef.current = null;
        sleepEndRef.current = null;
        setSleepTimerRemaining(null);
        setIsPlaying(false);
        if (soundRef.current) {
          try {
            soundRef.current.pause();
            soundRef.current.volume = 1;
          } catch {}
        }
        Alert.alert("Sleep Timer Ended 🌙", "Selah has gently paused your music. Goodnight!");
        return;
      }
      setSleepTimerRemaining(remaining);
    }, 1000);
  };

  // Fallback Time ticker (only active when native audio player is not attached)
  useEffect(() => {
    // YouTube videos report their own time, so the ticker is only for files without a player
    const isVideo = currentTrack?.sourceType === 'youtube' || Boolean(currentTrack?.youtubeId);
    if (isPlaying && !soundRef.current && !isVideo) {
      playbackTimer.current = setInterval(() => {
        setCurrentPosition((prev) => {
          if (prev >= duration && duration > 0) {
            if (repeatMode === 'one') {
              handleSeek(0);
              return 0;
            }
            handleNextTrack({ auto: true });
            return 0;
          }
          return prev + 1;
        });
      }, 1000);
    } else {
      if (playbackTimer.current) {
        clearInterval(playbackTimer.current);
      }
    }

    return () => {
      if (playbackTimer.current) {
        clearInterval(playbackTimer.current);
      }
    };
  }, [isPlaying, duration, repeatMode, handleNextTrack, currentTrack?.sourceType, currentTrack?.youtubeId]);

  // Toggle Favorite with permanent persistence
  const handleToggleFavorite = useCallback((trackId) => {
    setFavorites((prev) => {
      const updated = prev.includes(trackId)
        ? prev.filter((id) => id !== trackId)
        : [...prev, trackId];
      StorageService.saveFavorites(updated);
      return updated;
    });
  }, []);

  // Add individual local track
  const handleAddLocalTrack = useCallback((newTrack) => {
    setLocalTracks((prev) => {
      const updated = [newTrack, ...prev];
      StorageService.saveLocalTracks(updated);
      return updated;
    });
    setTracks((prev) => [newTrack, ...prev]);
  }, []);

  // Batch add local tracks (from auto-scan or multi-import)
  const handleBatchAddLocalTracks = useCallback((newTracks) => {
    if (!newTracks || newTracks.length === 0) return;
    setLocalTracks((prev) => {
      const existingIds = new Set(prev.map(t => t.id || t.uri));
      const fresh = newTracks.filter(t => !existingIds.has(t.id || t.uri));
      const updated = [...fresh, ...prev];
      StorageService.saveLocalTracks(updated);
      return updated;
    });
    setTracks((prev) => {
      const existingIds = new Set(prev.map(t => t.id || t.uri));
      const fresh = newTracks.filter(t => !existingIds.has(t.id || t.uri));
      return [...fresh, ...prev];
    });
    if (newTracks.length > 0) {
      setCurrentTrack((prev) => prev || newTracks[0]);
      setDuration((prev) => prev || newTracks[0].duration || 0);
    }
  }, []);

  // Apply a finished scan (adds new songs, removes deleted ones, refreshes song details)
  const applyScanResult = useCallback((scanResult) => {
    if (!scanResult || !scanResult.success) return { added: 0, removed: 0 };
    const found = scanResult.tracks || [];
    const kinds = scanResult.kinds || ['local-scan-', 'local-doc-'];
    const before = localTracksRef.current || [];
    const beforeIds = new Set(before.map((t) => t.id));
    const foundIds = new Set(found.map((t) => t.id));
    const summary = {
      added: found.filter((t) => !beforeIds.has(t.id)).length,
      removed: before.filter((t) => kinds.some((k) => String(t.id).startsWith(k)) && !foundIds.has(t.id)).length
    };
    setLocalTracks((prev) => {
      const merged = mergeScan(prev, found, kinds);
      if (merged !== prev) StorageService.saveLocalTracks(merged);
      return merged;
    });
    setTracks((prev) => mergeScan(prev, found, kinds));
    if (found.length > 0) {
      setCurrentTrack((prev) => prev || found[0]);
      setDuration((prev) => prev || found[0].duration || 0);
    }
    return summary;
  }, []);

  // Once a song has played, keep its real length
  const rememberDuration = useCallback((trackId, seconds) => {
    const fix = (list) => {
      let changed = false;
      const next = list.map((t) => {
        if (t.id === trackId && t.duration !== seconds) {
          changed = true;
          return { ...t, duration: seconds };
        }
        return t;
      });
      return changed ? next : list;
    };
    setLocalTracks((prev) => {
      const next = fix(prev);
      if (next !== prev) StorageService.saveLocalTracks(next);
      return next;
    });
    setTracks((prev) => fix(prev));
    setQueueOverride((prev) => (prev ? fix(prev) : prev));
  }, []);

  useEffect(() => {
    rememberDurationRef.current = rememberDuration;
  }, [rememberDuration]);

  // Scan for music, adding songs batch by batch so they appear while scanning
  const runDeviceScan = useCallback(async (opts) => {
    if (scanningRef.current) return null;
    scanningRef.current = true;
    setScanStatus({ state: 'scanning', count: 0, latest: '' });
    try {
      const res = await ScannerService.scanDeviceAudio({
        knownIds: (opts && opts.knownIds) || ScannerService.upToDateIds(localTracksRef.current),
        full: Boolean(opts && opts.full), // computer app: scan the whole computer
        onProgress: (count, pageTracks) => {
          if (pageTracks && pageTracks.length > 0) handleBatchAddLocalTracks(pageTracks);
          setScanStatus({
            state: 'scanning',
            count,
            latest: pageTracks && pageTracks.length > 0 ? pageTracks[pageTracks.length - 1].title : ''
          });
        }
      });
      applyScanResult(res);
      if (res && res.success) {
        setScanStatus({ state: 'done', count: (res.tracks || []).length, latest: '' });
      } else if (res && res.error === 'Permission not granted') {
        setScanStatus({ state: 'denied', count: 0, latest: '' });
      } else {
        setScanStatus({ state: 'error', count: 0, latest: '', message: (res && res.error) || 'Scan failed' });
      }
      return res;
    } catch (err) {
      setScanStatus({ state: 'error', count: 0, latest: '', message: err?.message || 'Scan failed' });
      return null;
    } finally {
      scanningRef.current = false;
    }
  }, [applyScanResult, handleBatchAddLocalTracks]);

  // Detailed scan with the scan screen: every folder, every file, real song details
  const runDeepScan = useCallback(async () => {
    if (deepScanningRef.current) {
      setDeepScan((prev) => ({ ...prev, visible: true }));
      return null;
    }
    deepScanningRef.current = true;
    deepCancelRef.current = false;
    deepProgressRef.current = null;
    setDeepScan({ visible: true, state: 'running', step: 1, found: 0, folders: 0, files: 0, done: 0, total: 0, folder: '', seconds: 0 });
    setScanStatus({ state: 'scanning', count: 0, latest: '' });
    // update the scan screen a few times per second
    const timer = setInterval(() => {
      const p = deepProgressRef.current;
      if (!p) return;
      setDeepScan((prev) => (prev.state === 'running' ? { ...prev, ...p } : prev));
      setScanStatus({ state: 'scanning', count: p.found || 0, latest: '' });
    }, 250);
    try {
      const res = await ScannerService.deepScanDeviceAudio({
        onProgress: (p) => {
          deepProgressRef.current = { ...(deepProgressRef.current || {}), ...p };
        },
        shouldCancel: () => deepCancelRef.current
      });
      clearInterval(timer);
      if (!res || !res.success) {
        const denied = Boolean(res && res.error === 'Permission not granted');
        setDeepScan((prev) => ({ ...prev, state: denied ? 'denied' : 'error', message: res && res.error }));
        setScanStatus(
          denied
            ? { state: 'denied', count: 0, latest: '' }
            : { state: 'error', count: 0, latest: '', message: (res && res.error) || 'Scan failed' }
        );
        return res;
      }
      const summary = applyScanResult(res);
      setDeepScan((prev) => ({
        ...prev,
        ...(deepProgressRef.current || {}),
        state: 'done',
        total: res.tracks.length,
        added: summary.added,
        removed: summary.removed,
        cancelled: res.cancelled,
        seconds: res.seconds
      }));
      setScanStatus({ state: 'done', count: res.tracks.length, latest: '' });
      if (!res.cancelled) StorageService.setFlag('deepScanned', true);
      return res;
    } catch (err) {
      clearInterval(timer);
      setDeepScan((prev) => ({ ...prev, state: 'error', message: err?.message || 'Scan failed' }));
      setScanStatus({ state: 'error', count: 0, latest: '', message: err?.message || 'Scan failed' });
      return null;
    } finally {
      deepScanningRef.current = false;
    }
  }, [applyScanResult]);

  const stopDeepScan = useCallback(() => {
    deepCancelRef.current = true;
  }, []);
  const closeDeepScan = useCallback(() => setDeepScan((prev) => ({ ...prev, visible: false })), []);
  const clearResumeVideo = useCallback(() => setResumeVideo(null), []);

  // YouTube reports the real video time
  const handleVideoProgress = useCallback((seconds, total) => {
    setCurrentPosition(Math.floor(seconds));
    if (total > 0) setDuration(Math.floor(total));
  }, []);

  // Delete local track
  const handleDeleteLocalTrack = useCallback((trackId) => {
    setLocalTracks((prev) => {
      const updated = prev.filter((t) => t.id !== trackId);
      StorageService.saveLocalTracks(updated);
      return updated;
    });
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
  }, []);

  // Add YouTube Track with duplicate check
  const handleAddYouTubeTrack = useCallback((newTrack) => {
    if (!newTrack) return;
    setTracks((prev) => {
      if (prev.some((t) => t.id === newTrack.id || (newTrack.youtubeId && t.youtubeId === newTrack.youtubeId))) {
        return prev;
      }
      return [newTrack, ...prev];
    });
  }, []);

  // Create new custom playlist
  const handleCreatePlaylist = useCallback((name, initialTrackId) => {
    const newPl = {
      id: `pl-${Date.now()}`,
      name,
      trackIds: initialTrackId ? [initialTrackId] : [],
      createdAt: new Date().toISOString()
    };
    setPlaylists((prev) => {
      const updated = [newPl, ...prev];
      StorageService.savePlaylists(updated);
      return updated;
    });
    Alert.alert("Playlist Created 🎵", `"${name}" has been created!`);
  }, []);

  // Delete custom playlist
  const handleDeletePlaylist = useCallback((playlistId) => {
    setPlaylists((prev) => {
      const updated = prev.filter((p) => p.id !== playlistId);
      StorageService.savePlaylists(updated);
      return updated;
    });
  }, []);

  // Restore from Selah cloud: adds playlists, loved songs, play counts and your lyrics
  const handleRestore = useCallback(async (result) => {
    setPlaylists((prev) => {
      const byId = new Map(prev.map((p) => [p.id, p]));
      result.playlists.forEach((pl) => {
        const existing = byId.get(pl.id);
        byId.set(
          pl.id,
          existing
            ? { ...existing, name: pl.name || existing.name, trackIds: [...new Set([...(existing.trackIds || []), ...pl.trackIds])] }
            : { id: pl.id, name: pl.name || 'Restored playlist', trackIds: pl.trackIds, createdAt: new Date().toISOString() }
        );
      });
      const updated = [...byId.values()];
      StorageService.savePlaylists(updated);
      return updated;
    });
    setFavorites((prev) => {
      const updated = [...new Set([...prev, ...result.favorites])];
      StorageService.saveFavorites(updated);
      return updated;
    });
    const counts = { ...playCountsRef.current };
    Object.keys(result.playCounts).forEach((id) => {
      const restored = result.playCounts[id];
      if (!counts[id] || (restored.n || 0) > (counts[id].n || 0)) counts[id] = restored;
    });
    playCountsRef.current = counts;
    setPlayCounts(counts);
    StorageService.savePlayCounts(counts);
    // YouTube songs come straight back (they need no file)
    if (result.youtube && result.youtube.length > 0) {
      setTracks((prev) => {
        const have = new Set(prev.map((t) => t.youtubeId).filter(Boolean));
        const add = result.youtube.filter((t) => !have.has(t.youtubeId));
        return add.length ? [...prev, ...add] : prev;
      });
      refreshVideoDetails(result.youtube); // a backup keeps only video IDs: get titles and pictures
    }
    if (result.artists && result.artists.length > 0) {
      setFavoriteArtists((prev) => {
        const updated = [...new Set([...prev, ...result.artists])];
        StorageService.saveFavoriteArtists(updated);
        return updated;
      });
    }
    // Songs that are not on this phone: listed in Account, with "Find on YouTube"
    if (result.missing && result.missing.length > 0) {
      setSongsToGetBack((prev) => {
        const updated = mergeGetBack(prev, result.missing);
        StorageService.saveSongsToGetBack(updated);
        return updated;
      });
    }
    await Promise.all(Object.keys(result.lyrics).map((id) => StorageService.saveCustomLyrics(id, result.lyrics[id])));
  }, []);

  // Toggle track inside a playlist
  const handleToggleTrackInPlaylist = useCallback((playlistId, trackId) => {
    setPlaylists((prev) => {
      const updated = prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const exists = (pl.trackIds || []).includes(trackId);
        const newTrackIds = exists
          ? pl.trackIds.filter((id) => id !== trackId)
          : [...(pl.trackIds || []), trackId];
        return { ...pl, trackIds: newTrackIds };
      });
      StorageService.savePlaylists(updated);
      return updated;
    });
  }, []);

  // Play entire playlist
  const handlePlayPlaylist = useCallback((playlistTracks) => {
    if (!playlistTracks || playlistTracks.length === 0) return;
    setTracks((prev) => {
      const existingIds = new Set(prev.map(t => t.id));
      const fresh = playlistTracks.filter(t => !existingIds.has(t.id));
      return [...fresh, ...prev];
    });
    setQueueOverride(playlistTracks);
    handlePlayTrack(playlistTracks[0]);
  }, [handlePlayTrack]);

  // Open Add to Playlist Modal
  const handleOpenAddToPlaylist = useCallback((track) => {
    setPlaylistModalTrack(track);
  }, []);

  // Open Set Ringtone / Caller Tune Modal
  const handleOpenSetRingtone = useCallback((track) => {
    setRingtoneModalTrack(track || currentTrack);
  }, [currentTrack]);

  // Scripture & Prayer Bookmarks
  const handleAddBookmark = (entry) => {
    StorageService.addBookmark(entry).then((updated) => {
      if (updated) setBookmarks(updated);
    });
  };

  const handleDeleteBookmark = (bmId) => {
    StorageService.deleteBookmark(bmId).then((updated) => {
      if (updated) setBookmarks(updated);
    });
  };

  const handleJumpToBookmark = (bm) => {
    if (currentTrack?.id !== bm.trackId) {
      const target = tracks.find((t) => t.id === bm.trackId);
      if (target) {
        handlePlayTrack(target);
      }
    }
    setTimeout(() => {
      handleSeek(bm.timestamp);
    }, 300);
  };

  // Crossfade setting
  const handleSetCrossfade = (seconds) => {
    setCrossfadeSeconds(seconds);
    StorageService.saveSettings({ crossfadeSeconds: seconds });
  };

  // In-app tag editor save
  const handleSaveEditedTrack = (editedTrack) => {
    const updatedTrack = { ...editedTrack, userEdited: true }; // your edits are never overwritten by scans
    setLocalTracks((prev) => {
      const updated = prev.map((t) => (t.id === updatedTrack.id ? updatedTrack : t));
      StorageService.saveLocalTracks(updated);
      return updated;
    });
    setTracks((prev) => prev.map((t) => (t.id === updatedTrack.id ? updatedTrack : t)));
    if (currentTrack?.id === updatedTrack.id) {
      setCurrentTrack(updatedTrack);
    }
  };

  // What a cloud backup contains, always up to date (read when backing up)
  backupStateRef.current = { tracks, playlists, favorites, playCounts, artists: favoriteArtists, getBack: songsToGetBack };

  // YouTube songs you kept (in a playlist or loved) are saved, so they are still there after a restart
  useEffect(() => {
    if (!storageLoadedRef.current) return;
    const keep = new Set(favorites);
    playlists.forEach((pl) => (pl.trackIds || []).forEach((id) => keep.add(id)));
    const kept = tracks.filter((t) => t && t.youtubeId && keep.has(t.id));
    const sig = kept.map((t) => `${t.id}:${t.checkedAt || 0}`).join('|');
    if (sig === keptYouTubeRef.current) return;
    keptYouTubeRef.current = sig;
    StorageService.saveYouTubeSongs(
      kept.map(({ id, title, artist, album, duration, durationFormatted, youtubeId, coverUrl, checkedAt }) => ({
        id,
        title,
        artist,
        album,
        duration,
        durationFormatted,
        youtubeId,
        sourceType: 'youtube',
        coverUrl,
        checkedAt: checkedAt || 0
      }))
    );
  }, [tracks, favorites, playlists]);


  // ── Picture-in-picture (Android): a playing YouTube video keeps going in a small window ──
  const isVideoCurrent = Boolean(currentTrack && (currentTrack.sourceType === 'youtube' || currentTrack.youtubeId));
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const wideLayout = Platform.OS === 'web' && windowWidth >= WIDE_MIN_WIDTH;

  // Computer keyboard: Space plays or pauses, ← → skip 10 seconds in your own songs,
  // Shift+← → (or the keyboard's media keys) go to the previous or next song
  const keysRef = useRef(null);
  keysRef.current = { toggle: handleTogglePlay, seek: handleSeek, next: handleNextTrack, prev: handlePrevTrack, video: isVideoCurrent };
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const onKey = (e) => {
      const target = e.target;
      const tag = target && target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (target && target.isContentEditable)) return; // typing
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = keysRef.current;
      if (e.key === 'MediaPlayPause' || e.code === 'Space') {
        // a focused button already reacts to Space by itself
        if (e.code === 'Space' && target && target.closest && target.closest('[role="button"],button,a')) return;
        e.preventDefault();
        k.toggle();
      } else if (e.key === 'MediaTrackNext' || (e.shiftKey && e.key === 'ArrowRight')) {
        e.preventDefault();
        k.next();
      } else if (e.key === 'MediaTrackPrevious' || (e.shiftKey && e.key === 'ArrowLeft')) {
        e.preventDefault();
        k.prev();
      } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !k.video) {
        e.preventDefault();
        const step = e.key === 'ArrowRight' ? 10 : -10;
        const end = durationRef.current || 0;
        const next = Math.max(0, positionRef.current + step);
        k.seek(end > 0 ? Math.min(next, Math.max(0, end - 1)) : next);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const togglePlayRef = useRef(handleTogglePlay);
  togglePlayRef.current = handleTogglePlay;
  const isVideoCurrentRef = useRef(isVideoCurrent);
  isVideoCurrentRef.current = isVideoCurrent;

  // Leaving Selah opens the small window only while a video plays (Android 12+ does it by itself)
  useEffect(() => {
    setVideoPip({ video: isVideoCurrent, playing: isVideoCurrent && isPlaying });
  }, [isVideoCurrent, isPlaying]);

  // The small window opening/closing, and its play/pause button
  useEffect(() => {
    if (!pipAvailable()) return undefined;
    const change = onPipChange(setInPip);
    const action = onPipAction((name) => {
      if (name === PIP_PLAY_PAUSE) togglePlayRef.current();
    });
    // Closed with ✕: pause straight away (YouTube is never played with nothing on screen)
    const closed = onPipClosed(() => {
      setInPip(false);
      if (isVideoCurrentRef.current && isPlayingRef.current) togglePlayRef.current(false);
    });
    return () => {
      change.remove();
      action.remove();
      closed.remove();
    };
  }, []);

  // The window shrinking or growing tells us too (in case the message above is missed)
  useEffect(() => {
    if (!pipAvailable()) return undefined;
    setInPip(isInPip());
    const again = setTimeout(() => setInPip(isInPip()), 400); // Android can say so a moment later
    return () => clearTimeout(again);
  }, [windowWidth, windowHeight]);

  // Closing the small window (✕) pauses the video: YouTube is never played with nothing on screen.
  // Tapping it to open Selah again keeps it playing.
  const wasInPipRef = useRef(false);
  useEffect(() => {
    const was = wasInPipRef.current;
    wasInPipRef.current = inPip;
    if (!was || inPip) return undefined;
    const timer = setTimeout(() => {
      if (AppState.currentState !== 'active' && isPlayingRef.current) togglePlayRef.current(false);
    }, 700);
    return () => clearTimeout(timer);
  }, [inPip]);

  const openSmallWindow = useCallback(() => {
    enterVideoPip(isPlayingRef.current);
  }, []);

  // A song to get back is on this phone now: it goes back into its playlists by itself
  useEffect(() => {
    if (songsToGetBack.length === 0 || localTracks.length === 0) return;
    const { found, still } = findGotBack(songsToGetBack, localTracks);
    if (found.length === 0) return;
    setPlaylists((prev) => {
      const updated = prev.map((pl) => {
        const add = found.filter(({ song }) => (song.playlists || []).includes(pl.id)).map(({ track }) => track.id);
        return add.length ? { ...pl, trackIds: [...new Set([...(pl.trackIds || []), ...add])] } : pl;
      });
      StorageService.savePlaylists(updated);
      return updated;
    });
    const loved = found.filter(({ song }) => song.loved).map(({ track }) => track.id);
    if (loved.length > 0) {
      setFavorites((prev) => {
        const updated = [...new Set([...prev, ...loved])];
        StorageService.saveFavorites(updated);
        return updated;
      });
    }
    setSongsToGetBack(still);
    StorageService.saveSongsToGetBack(still);
  }, [localTracks, songsToGetBack]);

  // Long songs, sermons and videos you stopped part-way (newest first)
  const continueListening = useMemo(() => {
    const byId = new Map(tracks.map((t) => [t.id, t]));
    return Object.keys(songSpots)
      .map((id) => {
        const spot = songSpots[id];
        const track = byId.get(id) || (spot && spot.track);
        const length = (track && track.duration) || (spot && spot.length) || 0;
        if (!track || !spot || !(length > 0)) return null;
        return { track, position: spot.position || 0, length, at: spot.at || 0 };
      })
      .filter(Boolean)
      .sort((a, b) => b.at - a.at)
      .slice(0, 10);
  }, [songSpots, tracks]);

  // Filtered tracks
  const visibleTracks = useMemo(() => {
    return searchTracks(tracks, searchQuery);
  }, [tracks, searchQuery]);

  // Stable actions, so screens don't redraw every second while music plays
  const homeDevotion = useMemo(
    () => ({ ...devotionForDay(today + devotionOffset), streakDays: streakData.streakDays || 1 }),
    [today, devotionOffset, streakData.streakDays]
  );
  const openStats = useCallback(() => setIsStatsVisible(true), []);
  const navigateToYouTube = useCallback((query) => {
    if (query) setSearchQuery(query);
    setActiveTab('youtube');
  }, []);
  const nextDevotional = useCallback(() => setDevotionOffset((prev) => prev + 1), []);
  const songForToday = useMemo(() => songOfTheDay(localTracks, today), [localTracks, today]);
  const openLibraries = useCallback(() => setIsLibrariesVisible(true), []);
  // A genre or an artist: show its latest songs on YouTube (the top search box stays as it is)
  // channel: the artist's own channel, which gets their newest songs for far less of the day's search allowance
  const discoverOnYouTube = useCallback((query, channel) => {
    if (!query) return;
    setIsLibrariesVisible(false);
    setExternalSearch({ query, channel: channel || '', at: Date.now() });
    setActiveTab('youtube');
  }, []);
  const openArtist = useCallback((name) => discoverOnYouTube(artistSearch(name), artistChannel(name)), [discoverOnYouTube]);
  const findSongOnYouTube = useCallback(
    (song) => {
      setIsAccountVisible(false);
      discoverOnYouTube(getBackSearch(song));
    },
    [discoverOnYouTube]
  );
  const forgetSongToGetBack = useCallback((song) => {
    setSongsToGetBack((prev) => {
      const updated = prev.filter((g) => g.key !== song.key);
      StorageService.saveSongsToGetBack(updated);
      return updated;
    });
  }, []);
  const toggleFollowArtist = useCallback(
    (name) => {
      const next = favoriteArtists.includes(name)
        ? favoriteArtists.filter((n) => n !== name)
        : [...favoriteArtists, name];
      setFavoriteArtists(next);
      StorageService.saveFavoriteArtists(next);
    },
    [favoriteArtists]
  );
  const openLibrary = useCallback(() => setActiveTab('library'), []);
  const openPlaylists = useCallback(() => setActiveTab('playlists'), []);
  const openEditTags = useCallback((track) => setTagEditTrack(track), []);
  const toggleShuffle = useCallback(() => setIsShuffle((prev) => !prev), []);
  // Repeat: off → all songs → this song → off
  const toggleRepeat = useCallback(() => setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off')), []);

  // The Player tab is the full player (Now Playing / Lyrics / Up Next / Library)
  const openNowPlaying = () => {
    if (currentTrack?.sourceType === 'youtube' || currentTrack?.youtubeId) {
      setActiveTab('youtube');
    } else {
      setPlayerView('now');
      setActiveTab('player');
    }
  };
  const isImmersivePlayer = activeTab === 'player' && playerView !== 'library';

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.container, wideLayout && styles.containerWide]} testID="app-root">
        <StatusBar barStyle={scheme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={c.bg} />

      {/* Computer: Selah's menu on the left */}
      {wideLayout && !inPip && (
        <SideNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onOpenLibraries={() => setIsLibrariesVisible(true)}
          onOpenSound={() => setIsEqVisible(true)}
          onOpenAccount={isCloudReady() ? () => setIsAccountVisible(true) : undefined}
          account={account}
        />
      )}
      <MainColumn wide={wideLayout}>

      {/* Top Header */}
      {!isImmersivePlayer && !inPip && (
        <TopHeader
          streakDays={streakData.streakDays || 1}
          searchQuery={searchQuery}
          onSearchChange={(text) => {
            setSearchQuery(text);
            // Pages with no song list to filter: typing takes you to Home, where the results show
            if (text && (activeTab === 'playlists' || activeTab === 'settings')) setActiveTab('home');
          }}
          onOpenMenu={() => setIsHeaderMenuVisible(true)}
          account={account}
          onOpenAccount={isCloudReady() ? () => setIsAccountVisible(true) : undefined}
          onSubmitSearch={() => {
            // Typing shows the songs on your phone at once. Enter (or the search key) also searches YouTube,
            // from any page (on the YouTube page it starts at once, with no wait for the typing pause).
            const q = (searchQuery || '').trim();
            if (q) discoverOnYouTube(q);
          }}
          wide={wideLayout}
        />
      )}

      {/* Active Screen View */}
      <View style={styles.mainContent}>
        {activeTab === 'home' && (
          <HomeScreen
            devotion={homeDevotion}
            tracks={visibleTracks}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={handlePlayTrack}
            activeMood={activeMood}
            setActiveMood={setActiveMood}
            moodTags={MOOD_TAGS}
            onOpenAddToPlaylist={handleOpenAddToPlaylist}
            recentTracks={recentTracks}
            onOpenStats={openStats}
            searchQuery={searchQuery}
            onNavigateToYouTube={navigateToYouTube}
            favoriteArtists={favoriteArtists}
            onOpenArtist={openArtist}
            onNextDevotional={nextDevotional}
            onOpenLibraries={openLibraries}
            onOpenLibrary={openLibrary}
            playlists={playlists}
            onPlayPlaylist={handlePlayPlaylist}
            onOpenPlaylists={openPlaylists}
            scanStatus={scanStatus}
            continueListening={continueListening}
            songOfTheDay={songForToday}
          />
        )}

        {activeTab === 'player' && (
          <PlayerScreen
            view={playerView}
            onChangeView={setPlayerView}
            tracks={tracks}
            localTracks={localTracks}
            recentTracks={recentTracks}
            favorites={favorites}
            playlists={playlists}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={handlePlayTrack}
            onPlayQueueTrack={(t) => handlePlayTrack(t, { keepQueue: true })}
            onOpenAddToPlaylist={handleOpenAddToPlaylist}
            onTogglePlay={handleTogglePlay}
            onNext={handleNextTrack}
            onPrev={handlePrevTrack}
            isShuffle={isShuffle}
            onToggleShuffle={toggleShuffle}
            isRepeat={isRepeat}
            repeatMode={repeatMode}
            onToggleRepeat={toggleRepeat}
            isFavorite={favorites.includes(currentTrack?.id)}
            onToggleFavorite={handleToggleFavorite}
            currentPosition={currentPosition}
            duration={duration}
            onSeek={handleSeek}
            playbackSpeed={playbackSpeed}
            onSetSpeed={handleSetSpeed}
            sleepTimerRemaining={sleepTimerRemaining}
            onSetSleepTimer={handleSetSleepTimer}
            onOpenSetRingtone={PHONE_ONLY ? handleOpenSetRingtone : undefined}
            onOpenAudioTrimmer={PHONE_ONLY ? (t) => setTrimmerModalTrack(t || currentTrack) : undefined}
            onOpenCarMode={() => setIsCarModeVisible(true)}
            onOpenEqualizer={() => setIsEqVisible(true)}
            queue={queue}
            onRemoveFromQueue={(trackId) => setQueueOverride((prev) => (prev ?? tracks).filter((t) => t.id !== trackId))}
            onClearQueue={() => setQueueOverride(currentTrack ? [currentTrack] : [])}
            onOpenPrayerBookmarks={() => setIsBookmarksModalVisible(true)}
            bookmarksCount={bookmarks.filter((b) => b.trackId === currentTrack?.id).length}
          />
        )}

        {activeTab === 'library' && (
          <LocalLibraryScreen
            localTracks={localTracks}
            searchQuery={searchQuery}
            onAddLocalTrack={handleAddLocalTrack}
            onBatchAddLocalTracks={handleBatchAddLocalTracks}
            onPlayTrack={handlePlayTrack}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onDeleteTrack={handleDeleteLocalTrack}
            onOpenAddToPlaylist={handleOpenAddToPlaylist}
            onOpenSetRingtone={PHONE_ONLY ? handleOpenSetRingtone : undefined}
            onOpenEditTags={PHONE_ONLY ? openEditTags : undefined}
            scanStatus={scanStatus}
            onScan={runDeviceScan}
            onDeepScan={runDeepScan}
          />
        )}

        {/* One YouTube player for the whole app (it never restarts). On the YouTube tab: the full screen.
            On another tab while a video plays: Selah's floating window, so the video can always be seen
            (YouTube's rule: no playing from a hidden player). Paused: kept out of sight. */}
        <Animated.View
          style={
            inPip
              ? styles.pipVideo // the small picture-in-picture window: only the video
              : activeTab === 'youtube'
              ? { flex: 1 }
              : showFloatingVideo
              ? [styles.floatingVideo, { transform: floatPos.getTranslateTransform() }]
              : { position: 'absolute', top: -99999, left: -99999, width: 1, height: 1, opacity: 0 }
          }
          pointerEvents={inPip || activeTab === 'youtube' || showFloatingVideo ? 'auto' : 'none'}
          testID="youtube-area"
        >
          {showFloatingVideo && (
            <View style={styles.floatingBar}>
              <TouchableOpacity
                onPress={() => setActiveTab('youtube')}
                style={styles.floatingButton}
                accessibilityLabel="Open the YouTube tab"
                testID="float-open"
              >
                <Ionicons name="expand-outline" size={16} color="#FFFFFF" />
              </TouchableOpacity>
              <View style={styles.floatingDrag} {...floatPan.panHandlers} testID="float-drag" accessibilityLabel="Drag to move the video">
                <Ionicons name="move" size={22} color="#FFFFFF" />
                <Text style={styles.floatingDragText}>Hold and drag</Text>
              </View>
              <TouchableOpacity
                onPress={() => handleTogglePlay(false)}
                style={styles.floatingButton}
                accessibilityLabel="Stop the video"
                testID="float-close"
              >
                <Ionicons name="close" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          )}
          <YouTubeWatchScreen
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            searchQuery={activeTab === 'youtube' ? searchQuery : ''}
            onPlayTrack={handlePlayTrack}
            onTogglePlayPause={handleTogglePlay}
            onAddYouTubeTrack={handleAddYouTubeTrack}
            onOpenAddToPlaylist={handleOpenAddToPlaylist}
            isShuffle={isShuffle}
            onToggleShuffle={toggleShuffle}
            isRepeat={isRepeat}
            repeatMode={repeatMode}
            onToggleRepeat={toggleRepeat}
            onPrevTrack={handlePrevTrack}
            onNextTrack={handleNextTrack}
            isActive={activeTab === 'youtube'}
            onVideoProgress={handleVideoProgress}
            resumeAt={resumeVideo}
            onResumeDone={clearResumeVideo}
            externalSearch={externalSearch}
            pipMode={inPip}
            floatSize={showFloatingVideo ? FLOATING_VIDEO_SIZE : 0}
            onOpenSmallWindow={pipAvailable() ? openSmallWindow : undefined}
          />
        </Animated.View>

        {activeTab === 'playlists' && (
          <PlaylistsScreen
            tracks={tracks}
            favorites={favorites}
            onPlayTrack={handlePlayTrack}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            playlists={playlists}
            onCreatePlaylist={handleCreatePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onPlayPlaylist={handlePlayPlaylist}
            onToggleTrackInPlaylist={handleToggleTrackInPlaylist}
            playCounts={playCounts}
          />
        )}

        {activeTab === 'settings' && (
          <EqualizerScreen 
            sleepTimerRemaining={sleepTimerRemaining}
            onSetSleepTimer={handleSetSleepTimer}
            playbackSpeed={playbackSpeed}
            onSetSpeed={handleSetSpeed}
            crossfadeSeconds={crossfadeSeconds}
            onSetCrossfade={handleSetCrossfade}
          />
        )}
      </View>

      {/* Selah Floating Bottom Mini-Player Bar */}
      {!isImmersivePlayer && !inPip && (
        <MiniPlayerBar
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          onNext={handleNextTrack}
          onOpenFullPlayer={openNowPlaying}
          currentPosition={currentPosition}
          duration={duration}
        />
      )}
      </MainColumn>

      {/* Add To Playlist Modal */}
      <AddToPlaylistModal
        visible={Boolean(playlistModalTrack)}
        track={playlistModalTrack}
        playlists={playlists}
        onClose={() => setPlaylistModalTrack(null)}
        onToggleTrackInPlaylist={handleToggleTrackInPlaylist}
        onCreatePlaylist={handleCreatePlaylist}
      />

      {/* Set Caller Tune / Ringtone Modal */}
      <SetRingtoneModal
        visible={Boolean(ringtoneModalTrack)}
        track={ringtoneModalTrack}
        onClose={() => setRingtoneModalTrack(null)}
      />

      {/* Audio Trimmer & Ringtone Cutter Modal */}
      <AudioTrimmerModal
        visible={Boolean(trimmerModalTrack)}
        track={trimmerModalTrack}
        duration={duration}
        onClose={() => setTrimmerModalTrack(null)}
        onPlayPreview={(start) => {
          handleSeek(start);
          setIsPlaying(true);
          if (soundRef.current) {
            try { soundRef.current.play(); } catch {}
          }
        }}
        onApplyRingtone={(track) => {
          setTrimmerModalTrack(null);
          setRingtoneModalTrack(track);
        }}
      />

      {/* Fullscreen Car & Stage Mode Modal */}
      <CarModeModal
        visible={isCarModeVisible}
        onClose={() => setIsCarModeVisible(false)}
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        onNext={handleNextTrack}
        onPrev={handlePrevTrack}
        isFavorite={favorites.includes(currentTrack?.id)}
        onToggleFavorite={handleToggleFavorite}
      />

      {/* Worship Journey & Listening Statistics Modal */}
      <ListeningStatsModal
        visible={isStatsVisible}
        onClose={() => setIsStatsVisible(false)}
        stats={listeningStats}
        streakDays={streakData?.streakDays || 1}
        favoritesCount={favorites.length}
      />

      {/* Scripture & Prayer Bookmarks Modal */}
      <PrayerBookmarksModal
        visible={isBookmarksModalVisible}
        onClose={() => setIsBookmarksModalVisible(false)}
        currentTrack={currentTrack}
        currentPosition={currentPosition}
        bookmarks={bookmarks}
        onAddBookmark={handleAddBookmark}
        onDeleteBookmark={handleDeleteBookmark}
        onJumpToBookmark={handleJumpToBookmark}
      />

      {/* In-App ID3 Tag Editor Modal */}
      <EditTagsModal
        visible={Boolean(tagEditTrack)}
        track={tagEditTrack}
        onClose={() => setTagEditTrack(null)}
        onSaveTrack={handleSaveEditedTrack}
      />

      {/* Detailed music scan */}
      <DeepScanModal scan={showIntro ? null : deepScan} onStop={stopDeepScan} onClose={closeDeepScan} />

      {/* Header Menu Drawer Modal */}
      <HeaderMenuModal
        visible={isHeaderMenuVisible}
        onClose={() => setIsHeaderMenuVisible(false)}
        onOpenEq={() => setIsEqVisible(true)}
        onOpenStats={openStats}
        onOpenSleepTimer={() => setIsEqVisible(true)}
        onOpenAccount={isCloudReady() ? () => setIsAccountVisible(true) : undefined}
        onOpenTour={openTour}
        onOpenWhatsNew={openWhatsNew}
        streakDays={streakData?.streakDays || 1}
      />

      <AccountModal
        visible={isAccountVisible}
        onClose={() => setIsAccountVisible(false)}
        account={account}
        onAccountChange={handleAccountChange}
        getState={() => backupStateRef.current}
        onRestore={handleRestore}
        songsToGetBack={songsToGetBack}
        onFindSong={findSongOnYouTube}
        onForgetSong={forgetSongToGetBack}
      />

      {/* Equalizer & Sound Settings Modal */}
      <Modal
        visible={isEqVisible}
        animationType="slide"
        onRequestClose={() => setIsEqVisible(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: c.inverse }}>
          <EqualizerScreen
            onClose={() => setIsEqVisible(false)}
            sleepTimerRemaining={sleepTimerRemaining}
            onSetSleepTimer={handleSetSleepTimer}
            playbackSpeed={playbackSpeed}
            onSetSpeed={handleSetSpeed}
            crossfadeSeconds={crossfadeSeconds}
            onSetCrossfade={handleSetCrossfade}
          />
        </SafeAreaView>
      </Modal>

      {/* Libraries: genres and artists to follow; each shows its latest songs on YouTube */}
      <LibrariesModal
        visible={isLibrariesVisible}
        onClose={() => setIsLibrariesVisible(false)}
        followed={favoriteArtists}
        onToggleFollow={toggleFollowArtist}
        onSearch={discoverOnYouTube}
      />

      {/* First-Time Onboarding Favorite Artists Modal */}
      <OnboardingArtistsModal
        visible={isOnboardingVisible && !showIntro}
        onClose={() => {
          setIsOnboardingVisible(false);
          StorageService.setHasOnboarded(true);
          startTourAfterOnboarding();
        }}
        onFinish={(selectedArtists) => {
          const list = Array.isArray(selectedArtists)
            ? selectedArtists
            : (selectedArtists?.artists || []);
          setFavoriteArtists(list);
          StorageService.saveFavoriteArtists(list);
          StorageService.setHasOnboarded(true);
          setIsOnboardingVisible(false);
          startTourAfterOnboarding();
        }}
        onComplete={(res) => {
          const list = Array.isArray(res)
            ? res
            : (res?.artists || []);
          setFavoriteArtists(list);
          StorageService.saveFavoriteArtists(list);
          StorageService.setHasOnboarded(true);
          setIsOnboardingVisible(false);
          startTourAfterOnboarding();
        }}
      />

      {/* The guided tour (first start, or "Show me around") and what's new (after an update) */}
      <GuidedTour visible={tourVisible && !showIntro && !isOnboardingVisible} onDone={endTour} />
      <WhatsNewModal
        news={!showIntro && !tourVisible && !isOnboardingVisible ? whatsNew : null}
        onClose={() => setWhatsNew(null)}
      />

      {/* Bottom Navigation Tabs (phones and narrow windows; computers have the menu on the left) */}
      {!inPip && !wideLayout && (
        <BottomTabs
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onSelectTab={setActiveTab}
        />
      )}
      </SafeAreaView>

      {/* Opening: the logo and "SELAH", then Home */}
      {showIntro && <IntroSplash onDone={endIntro} />}
    </SafeAreaProvider>
  );
}

const makeStyles = (c) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bg
  },
  containerWide: {
    flexDirection: 'row'
  },
  mainContent: {
    flex: 1
  },
  pipVideo: {
    ...StyleSheet.absoluteFill,
    zIndex: 50,
    elevation: 50,
    backgroundColor: '#000000'
  },
  // Selah's floating video window on other tabs: a 200×200 player (YouTube's minimum) with its buttons above
  floatingVideo: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: FLOATING_VIDEO_SIZE,
    height: FLOATING_VIDEO_SIZE + FLOATING_BAR_HEIGHT,
    zIndex: 40,
    elevation: 12,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#000000',
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 }
  },
  floatingBar: {
    height: FLOATING_BAR_HEIGHT,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    backgroundColor: '#111318'
  },
  floatingDrag: { flex: 1, height: FLOATING_BAR_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  floatingDragText: { color: '#9CA3AF', fontSize: 10, fontWeight: '700', marginTop: -2 },
  floatingButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }
});

export default function App() {
  return (
    <ThemeProvider>
      <SelahApp />
      <WebAlertHost />
    </ThemeProvider>
  );
}
