import React, { useState, useEffect, useRef } from 'react';
import { 
  View, 
  Text, 
  ScrollView, 
  TouchableOpacity, 
  TextInput, 
  StyleSheet, 
  Image, 
  Dimensions, 
  Alert,
  ActivityIndicator,
  Keyboard,
  Share,
  Linking,
  useWindowDimensions,
  Platform
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { artistSearch, artistChannel } from '../data/discover';
import YoutubePlayer from '../components/YouTubeVideo';
import { WIDE_MIN_WIDTH, SIDE_NAV_WIDTH } from '../components/navTabs';
import YouTubeService, { extractVideoId, searchYouTubeWithStatus } from '../services/youtubeService';
import { useColors, useThemedStyles } from '../theme/ThemeContext';

const { width } = Dimensions.get('window');

// YouTube's Required Minimum Functionality: the player at least 200×200, and any video
// picture you tap to start a video at least 120×70
export const MIN_PLAYER_SIZE = 200;

// What an empty search list says. "resting": YouTube gives Selah a limited number of searches each day.
export const SEARCH_PROBLEMS = {
  none: {
    icon: 'musical-notes-outline',
    title: (q) => `No songs found for "${q}"`,
    text: 'Try searching an artist like "Brandon Lake" or "CeCe Winans"'
  },
  resting: {
    icon: 'moon-outline',
    title: () => 'Search is resting until tomorrow morning',
    text: 'YouTube gives Selah a limited number of searches each day. Your saved songs and videos still play.'
  },
  offline: {
    icon: 'cloud-offline-outline',
    title: () => 'No internet connection',
    text: 'Connect to the internet, then search again.'
  },
  busy: {
    icon: 'alert-circle-outline',
    title: () => "YouTube search isn't available right now",
    text: 'Please try again in a little while.'
  }
};
export const MIN_VIDEO_PICTURE = { width: 120, height: 70 };

// artist: the chip asks the artist's own channel (about 3 units, not 100)
const HEADER_SEARCH_WAIT = 1000;
const QUICK_SEARCH_CHIPS = [
  { id: 'curated', label: 'Curated Praise' },
  { id: 'brandon-lake', label: 'Brandon Lake', artist: 'Brandon Lake' },
  { id: 'cece-winans', label: 'CeCe Winans', artist: 'CeCe Winans' },
  { id: 'maverick-city', label: 'Maverick City', artist: 'Maverick City Music' },
  { id: 'dunsin-oyekan', label: 'Dunsin Oyekan', artist: 'Dunsin Oyekan' },
  { id: 'nathaniel-bassey', label: 'Nathaniel Bassey', artist: 'Nathaniel Bassey' },
  { id: 'hillsong', label: 'Hillsong', artist: 'Hillsong Worship' },
  { id: 'elevation', label: 'Elevation Worship', artist: 'Elevation Worship' },
  { id: 'instrumental-prayer', label: 'Prayer Piano', query: 'Instrumental Prayer Worship Piano' }
];

const DEFAULT_FEATURED = [
  {
    id: "yt-gIWCDgNt5ww",
    title: "Chris Tomlin // Full Live Worship Set",
    artist: "Worship Together",
    youtubeId: "gIWCDgNt5ww",
    duration: 1420,
    durationFormatted: "23:40",
    sourceType: "youtube",
    coverUrl: "https://img.youtube.com/vi/gIWCDgNt5ww/hqdefault.jpg"
  },
  {
    id: "yt-8TkS5TdCr-I",
    title: "Powerful Worship Songs for Prayer",
    artist: "Nonstop Gospel Worship",
    youtubeId: "8TkS5TdCr-I",
    duration: 536,
    durationFormatted: "8:56",
    sourceType: "youtube",
    coverUrl: "https://img.youtube.com/vi/8TkS5TdCr-I/hqdefault.jpg"
  },
  {
    id: "yt-8YKJVx4qxcs",
    title: "Best Hillsong Worship Songs of All Time",
    artist: "Hillsong UNITED",
    youtubeId: "8YKJVx4qxcs",
    duration: 599,
    durationFormatted: "9:59",
    sourceType: "youtube",
    coverUrl: "https://img.youtube.com/vi/8YKJVx4qxcs/hqdefault.jpg"
  },
  {
    id: "yt-t9FnJSY_EsQ",
    title: "Oceans (Where Feet May Fail) - Worship Music",
    artist: "Christian Worship",
    youtubeId: "t9FnJSY_EsQ",
    duration: 536,
    durationFormatted: "8:56",
    sourceType: "youtube",
    coverUrl: "https://img.youtube.com/vi/t9FnJSY_EsQ/hqdefault.jpg"
  },
  {
    id: "yt-U3Vokwa1uBA",
    title: "2 Hours Deep Worship - Dunsin Oyekan & Worship Songs",
    artist: "Chanting Chapel",
    youtubeId: "U3Vokwa1uBA",
    duration: 7200,
    durationFormatted: "2:00:00",
    sourceType: "youtube",
    coverUrl: "https://img.youtube.com/vi/U3Vokwa1uBA/hqdefault.jpg"
  }
];

function YouTubeWatchScreen({
  currentTrack,
  isPlaying,
  searchQuery = '',
  onPlayTrack,
  onTogglePlayPause,
  onAddYouTubeTrack,
  onOpenAddToPlaylist,
  isShuffle = false,
  onToggleShuffle,
  isRepeat = false,
  onToggleRepeat,
  repeatMode: repeatModeProp,
  onPrevTrack,
  onNextTrack,
  isActive = false,
  onVideoProgress,
  resumeAt,
  onResumeDone,
  externalSearch, // { query, at }: Libraries asking for "the latest songs" of a genre or artist
  pipMode = false, // Selah is shrunk to the small picture-in-picture window (Android)
  floatSize = 0, // on another tab: only the video, in Selah's floating window (this many points square)
  onOpenSmallWindow // shows the small-window button (only where picture-in-picture works)
}) {
  const videoOnly = pipMode || floatSize > 0;
  const c = useColors();
  const styles = useThemedStyles(makeStyles);
  const win = useWindowDimensions();
  const [localSearch, setLocalSearch] = useState(searchQuery || '');
  const [activeChip, setActiveChip] = useState('curated');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchProblem, setSearchProblem] = useState(null); // why a search showed nothing: 'resting' | 'offline' | 'busy'
  const [isCustomExpanded, setIsCustomExpanded] = useState(false);
  const [inputUrl, setInputUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const repeatMode = repeatModeProp || (isRepeat ? 'all' : 'off'); // one repeat setting for the whole app
  const [selectedYtVideo, setSelectedYtVideo] = useState(
    currentTrack?.sourceType === 'youtube' && currentTrack?.youtubeId 
      ? currentTrack 
      : DEFAULT_FEATURED[0]
  );
  const [isYtPlaying, setIsYtPlaying] = useState(false);
  const [isPlayerReady, setIsPlayerReady] = useState(false);

  // Synchronize when currentTrack prop updates to a YouTube track
  useEffect(() => {
    if (currentTrack?.sourceType === 'youtube' && currentTrack?.youtubeId) {
      setSelectedYtVideo(currentTrack);
    }
  }, [currentTrack]);

  // The video only plays while a YouTube video is Selah's current song.
  // As soon as you start one of your own songs, the video pauses.
  const ytIsCurrent = currentTrack?.sourceType === 'youtube' || Boolean(currentTrack?.youtubeId);
  useEffect(() => {
    setIsYtPlaying(ytIsCurrent ? isPlaying : false);
  }, [isPlaying, ytIsCurrent, currentTrack?.id]);

  // Tell the video player straight away too: on some Android phones the player's
  // "play" setting alone never reaches the video, so pause from the bottom bar did nothing
  useEffect(() => {
    if (!isPlayerReady) return;
    const player = playerRef.current;
    if (!player) return;
    try {
      if (isYtPlaying) {
        if (typeof player.playVideo === 'function') player.playVideo();
      } else if (typeof player.pauseVideo === 'function') {
        player.pauseVideo();
      }
    } catch {}
  }, [isYtPlaying, isPlayerReady]);

  // Tell the app where the video really is (keeps the progress bar and lyrics in time)
  useEffect(() => {
    if (!ytIsCurrent || !isYtPlaying || !isPlayerReady || !onVideoProgress) return undefined;
    const timer = setInterval(async () => {
      try {
        const player = playerRef.current;
        if (!player || typeof player.getCurrentTime !== 'function') return;
        const [time, total] = await Promise.all([
          player.getCurrentTime(),
          typeof player.getDuration === 'function' ? player.getDuration() : Promise.resolve(0)
        ]);
        if (typeof time === 'number') onVideoProgress(time, typeof total === 'number' ? total : 0);
      } catch {}
    }, 1000);
    return () => clearInterval(timer);
  }, [ytIsCurrent, isYtPlaying, isPlayerReady, onVideoProgress]);

  const scrollRef = useRef(null);
  const playerRef = useRef(null);

  // The small window shows the top of the screen: make sure that is the video
  useEffect(() => {
    if (videoOnly && scrollRef.current && scrollRef.current.scrollTo) {
      scrollRef.current.scrollTo({ y: 0, animated: false });
    }
  }, [videoOnly]);


  const cycleRepeatMode = () => {
    if (onToggleRepeat) onToggleRepeat();
  };

  const toggleShuffleMode = () => {
    if (onToggleShuffle) {
      onToggleShuffle();
    }
  };

  // Where the results start on this page, so a search from the top box (or Libraries) can
  // scroll down to them: below the video they are often out of sight, which looked like
  // "the top search box does nothing"
  const belowVideoY = useRef(0); // where the search box and results start (below the video)
  const resultsY = useRef(0); // where the results start inside that part
  const headerTimer = useRef(null);
  const showResults = () => {
    if (videoOnly || !scrollRef.current || !scrollRef.current.scrollTo) return;
    scrollRef.current.scrollTo({ y: Math.max(0, belowVideoY.current + resultsY.current - 8), animated: true });
  };

  // Synchronize when global searchQuery prop updates from TopHeader
  // (Each YouTube search uses up part of the day's allowance, so this waits until typing has stopped.)
  useEffect(() => {
    const typed = (searchQuery || '').trim();
    if (!typed || typed === localSearch.trim()) return undefined;
    setLocalSearch(searchQuery);
    if (typed.length < 3) return undefined;
    headerTimer.current = setTimeout(() => {
      headerTimer.current = null;
      performSearch(typed);
      showResults();
    }, HEADER_SEARCH_WAIT);
    return () => {
      clearTimeout(headerTimer.current);
      headerTimer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  // Execute direct YouTube Search
  const performSearch = async (term, channel = '') => {
    const q = (term || '').trim();
    if (!q) {
      setSearchResults([]);
      setHasSearched(false);
      setSearchProblem(null);
      setIsSearching(false);
      return;
    }

    try {
      setIsSearching(true);
      setHasSearched(true);
      setSearchProblem(null);
      const { results, problem } = await searchYouTubeWithStatus(q, { channel, max: 20 });
      setSearchResults(results);
      setSearchProblem(results.length === 0 ? problem : null);
    } catch (err) {
      console.error('YouTube search error:', err);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchSubmit = () => {
    Keyboard.dismiss();
    performSearch(localSearch);
  };

  // Save a video from the results to a playlist, without playing it. It joins your songs too,
  // so the playlist can show it (and it is kept after closing the app).
  const saveVideoToPlaylist = (video) => {
    if (!video || !onOpenAddToPlaylist) return;
    if (onAddYouTubeTrack) onAddYouTubeTrack(video);
    onOpenAddToPlaylist(video);
  };

  // A genre or artist picked in Libraries: show its latest songs
  useEffect(() => {
    if (!externalSearch || !externalSearch.query) return;
    // Enter pressed in the top box: search now (no second search when the typing pause ends)
    if (headerTimer.current) {
      clearTimeout(headerTimer.current);
      headerTimer.current = null;
    }
    setLocalSearch(externalSearch.query);
    performSearch(externalSearch.query, externalSearch.channel || '');
    showResults();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSearch]);

  const handleChipSelect = (chip) => {
    setActiveChip(chip.id);
    if (chip.id === 'curated') {
      setLocalSearch('');
      setSearchResults([]);
      setHasSearched(false);
      setSearchProblem(null);
    } else {
      const query = chip.artist ? artistSearch(chip.artist) : chip.query;
      setLocalSearch(query);
      performSearch(query, chip.artist ? artistChannel(chip.artist) : '');
    }
  };

  const handleClearSearch = () => {
    setLocalSearch('');
    setSearchResults([]);
    setHasSearched(false);
    setSearchProblem(null);
    setActiveChip('curated');
  };

  // Play a YouTube item and shift it to the TOP player
  const handleSelectVideo = (item) => {
    setSelectedYtVideo(item);
    setIsYtPlaying(true);
    if (onAddYouTubeTrack) {
      onAddYouTubeTrack(item);
    }
    if (onPlayTrack) {
      onPlayTrack(item);
    }
    // Scroll directly up to the top player so user sees it playing immediately
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ y: 0, animated: true });
    }
  };

  // Load custom URL or direct ID
  const handleLoadCustom = () => {
    const vidId = extractVideoId(inputUrl);
    if (!vidId) {
      Alert.alert("Invalid Link", "Please paste a valid YouTube video URL or 11-character video ID.");
      return;
    }

    const newTrack = {
      id: `yt-custom-${Date.now()}`,
      title: videoTitle.trim() || `YouTube Stream (${vidId})`,
      artist: "YouTube Video",
      album: "YouTube Watch",
      duration: 300,
      durationFormatted: "5:00",
      sourceType: "youtube",
      youtubeId: vidId,
      coverUrl: `https://img.youtube.com/vi/${vidId}/hqdefault.jpg`,
      lyrics: `[Streaming from YouTube: ${vidId}]`
    };

    handleSelectVideo(newTrack);
    setInputUrl('');
    setVideoTitle('');
    setIsCustomExpanded(false);
  };

  const handleShareVideo = (item) => {
    if (!item?.youtubeId) return;
    Share.share({
      message: `Listen to "${item.title}" on Selah: https://www.youtube.com/watch?v=${item.youtubeId}`
    });
  };

  // Next video in list
  const handleNextVideo = (allowWrap = true) => {
    if (displayVideos.length === 0) return;
    if (isShuffle) {
      handlePlayRandomVideo();
      return;
    }
    const curIdx = displayVideos.findIndex(v => (v.youtubeId || v.id) === currentYtId);
    if (curIdx !== -1 && curIdx < displayVideos.length - 1) {
      handleSelectVideo(displayVideos[curIdx + 1]);
    } else if (allowWrap && displayVideos.length > 0) {
      handleSelectVideo(displayVideos[0]);
    }
  };

  // Previous video in list
  const handlePrevVideo = () => {
    if (displayVideos.length === 0) return;
    const curIdx = displayVideos.findIndex(v => (v.youtubeId || v.id) === currentYtId);
    if (curIdx > 0) {
      handleSelectVideo(displayVideos[curIdx - 1]);
    } else if (displayVideos.length > 0) {
      handleSelectVideo(displayVideos[displayVideos.length - 1]);
    }
  };

  // Play random video for shuffle mode
  const handlePlayRandomVideo = () => {
    if (displayVideos.length === 0) return;
    if (displayVideos.length === 1) {
      handleSelectVideo(displayVideos[0]);
      return;
    }
    let randIdx = Math.floor(Math.random() * displayVideos.length);
    const curIdx = displayVideos.findIndex(v => (v.youtubeId || v.id) === currentYtId);
    if (randIdx === curIdx) {
      randIdx = (randIdx + 1) % displayVideos.length;
    }
    handleSelectVideo(displayVideos[randIdx]);
  };

  // Replay current video for single-track loop mode
  const handleReplayCurrent = () => {
    try {
      if (playerRef.current && typeof playerRef.current.seekTo === 'function') {
        playerRef.current.seekTo(0, true);
      }
    } catch (_) {}
    setIsYtPlaying(true);
    if (onTogglePlayPause) {
      onTogglePlayPause(true);
    }
  };

  // Master play/pause: always goes through the app, so it really pauses
  const handleTogglePlayBtn = () => {
    const activeVideo = selectedYtVideo || DEFAULT_FEATURED[0];
    const isThisVideoCurrent = ytIsCurrent && currentTrack?.youtubeId === activeVideo.youtubeId;
    if (!isThisVideoCurrent) {
      if (onAddYouTubeTrack) onAddYouTubeTrack(activeVideo);
      if (onPlayTrack) onPlayTrack(activeVideo);
      return;
    }
    const willPlay = !isPlaying;
    setIsYtPlaying(willPlay);
    if (onTogglePlayPause) onTogglePlayPause(willPlay);
  };

  // Callback when YouTube player state changes inside the iframe
  const handlePlayerStateChange = (state) => {
    if (!ytIsCurrent) {
      // A video that is not Selah's current song must never pause, play or replace your song
      if (state === 'playing') {
        if (isActive) {
          // You pressed play inside the YouTube player: switch to the video
          const video = selectedYtVideo || DEFAULT_FEATURED[0];
          if (onAddYouTubeTrack) onAddYouTubeTrack(video);
          if (onPlayTrack) onPlayTrack(video);
        } else {
          setIsYtPlaying(false);
        }
      }
      return;
    }
    if (state === 'playing') {
      setIsYtPlaying(true);
      if (onTogglePlayPause && !isPlaying) {
        onTogglePlayPause(true);
      }
    } else if (state === 'paused') {
      setIsYtPlaying(false);
      if (onTogglePlayPause && isPlaying) {
        onTogglePlayPause(false);
      }
    } else if (state === 'ended') {
      setIsYtPlaying(false);
      if (onTogglePlayPause && isPlaying) {
        onTogglePlayPause(false);
      }
      if (repeatMode === 'one') {
        handleReplayCurrent();
      } else if (isShuffle) {
        handlePlayRandomVideo();
      } else if (repeatMode === 'all') {
        const curIdx = displayVideos.findIndex(v => (v.youtubeId || v.id) === currentYtId);
        if (curIdx !== -1 && curIdx < displayVideos.length - 1) {
          handleSelectVideo(displayVideos[curIdx + 1]);
        } else if (displayVideos.length > 0) {
          handleSelectVideo(displayVideos[0]);
        }
      } else {
        const curIdx = displayVideos.findIndex(v => (v.youtubeId || v.id) === currentYtId);
        if (curIdx !== -1 && curIdx < displayVideos.length - 1) {
          handleSelectVideo(displayVideos[curIdx + 1]);
        }
      }
    }
  };

  // Determine current active YouTube ID
  const currentYtId = selectedYtVideo?.youtubeId || (DEFAULT_FEATURED[0]?.youtubeId || 'gIWCDgNt5ww');

  // Video list to display: search results if searched, otherwise default featured
  const displayVideos = hasSearched ? searchResults : DEFAULT_FEATURED;

  // Continue a video where you stopped (after reopening the app, or a long worship set)
  useEffect(() => {
    if (!resumeAt || !ytIsCurrent || !isYtPlaying || !isPlayerReady) return;
    if (resumeAt.id !== currentYtId) return;
    try {
      if (playerRef.current && typeof playerRef.current.seekTo === 'function') playerRef.current.seekTo(resumeAt.at, true);
    } catch {}
    if (onResumeDone) onResumeDone();
  }, [resumeAt, ytIsCurrent, isYtPlaying, isPlayerReady, currentYtId, onResumeDone]);

  const activeVideoTitle = selectedYtVideo?.title || DEFAULT_FEATURED[0].title;
  const activeVideoArtist = selectedYtVideo?.artist || DEFAULT_FEATURED[0].artist;

  // In the small picture-in-picture window only the video shows, filling it.
  // (Same player, only resized: the video never restarts.)
  // YouTube's rule: the player must be at least 200×200 (taller than 16:9 on narrow phones)
  // In Selah's floating window (other tabs) the player is a square of at least 200×200.
  // Computer: the video sits beside the menu, at most 960 wide and about half the window tall
  const computerVideoWidth =
    Platform.OS === 'web'
      ? Math.min(
          win.width - (win.width >= WIDE_MIN_WIDTH ? SIDE_NAV_WIDTH : 0) - 32,
          960,
          Math.round(win.height * 0.55 * (16 / 9))
        )
      : null;
  const playerHeight = pipMode
    ? win.height
    : floatSize > 0
    ? Math.max(MIN_PLAYER_SIZE, floatSize)
    : Math.max(MIN_PLAYER_SIZE, (computerVideoWidth || win.width - 32) * (9 / 16));
  const playerWidth = pipMode ? win.width : floatSize > 0 ? Math.max(MIN_PLAYER_SIZE, floatSize) : undefined;

  return (
    <ScrollView
      ref={scrollRef}
      style={videoOnly ? styles.pipScroll : styles.container}
      contentContainerStyle={videoOnly ? styles.pipContent : styles.content}
      scrollEnabled={!videoOnly}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* ── 1. TOP HERO PLAYER AREA ─────────────────────────────────── */}
      <View style={[styles.heroPlayerSection, videoOnly && styles.pipFill]}>
        {/* ── Single Persistent YouTube Player Container ── */}
        <View
          style={[
            styles.playerContainer,
            videoOnly && styles.pipFill,
            !videoOnly && computerVideoWidth ? { maxWidth: computerVideoWidth, alignSelf: 'center' } : null
          ]}
        >
          {/* Main YouTube Iframe Player (always kept mounted with full 16:9 dimensions so audio stream is never paused by OS) */}
          <View
            style={[styles.videoPlayerCard, videoOnly && styles.pipFill]}
            testID={pipMode ? 'yt-pip-video' : floatSize > 0 ? 'yt-float-video' : undefined}
          >
            <YoutubePlayer
              ref={playerRef}
              forceAndroidAutoplay={true}
              height={playerHeight}
              width={playerWidth}
              play={isYtPlaying}
              videoId={currentYtId}
              onReady={() => setIsPlayerReady(true)}
              onChangeState={handlePlayerStateChange}
              onError={(err) => {
                console.log('YouTube Player Error:', err);
              }}
              initialPlayerParams={{
                preventFullScreen: false,
                cc_lang_pref: "en",
                showClosedCaptions: false
              }}
              webViewProps={{
                allowsFullscreenVideo: true,
                androidLayerType: 'hardware',
                scrollEnabled: false,
                mediaPlaybackRequiresUserAction: false,
                allowsInlineMediaPlayback: true
              }}
            />
          </View>

        </View>

        {/* Now Playing Info Bar */}
        <View style={[styles.playingBar, videoOnly && styles.pipHidden]}>
          <View style={styles.playingBarLeft}>
            <View style={styles.livePulseDot} />
            <View style={{ flex: 1 }}>
              <Text style={styles.playingTitle} numberOfLines={1}>{activeVideoTitle}</Text>
              <Text style={styles.playingArtist} numberOfLines={1}>{activeVideoArtist}</Text>
            </View>
          </View>

          <View style={styles.playingActions}>
            {onOpenSmallWindow && ytIsCurrent && (
              <TouchableOpacity
                style={styles.actionIconBtn}
                onPress={onOpenSmallWindow}
                accessibilityLabel="Keep watching in a small window"
                testID="yt-small-window"
              >
                <MaterialCommunityIcons name="picture-in-picture-bottom-right" size={18} color={c.ink} />
              </TouchableOpacity>
            )}

            {onOpenAddToPlaylist && (
              <TouchableOpacity 
                style={styles.actionIconBtn}
                onPress={() => onOpenAddToPlaylist(currentTrack || DEFAULT_FEATURED[0])}
                accessibilityLabel="Add to a playlist"
                testID="yt-add-to-playlist"
              >
                <Ionicons name="bookmark-outline" size={18} color={c.ink} />
              </TouchableOpacity>
            )}

            <TouchableOpacity 
              style={styles.actionIconBtn}
              onPress={() => handleShareVideo(currentTrack || DEFAULT_FEATURED[0])}
              title="Share"
            >
              <Ionicons name="share-social-outline" size={18} color={c.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity 
              style={styles.actionIconBtn}
              onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${currentYtId}`)}
              title="Watch on YouTube App"
            >
              <Ionicons name="logo-youtube" size={18} color="#EF4444" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Playback Controls Row: Shuffle, Prev, Master Play/Pause, Next, Loop */}
        <View style={[styles.controlsRow, videoOnly && styles.pipHidden]}>
          {/* Shuffle Toggle */}
          <TouchableOpacity 
            style={[styles.ctrlBtn, isShuffle && styles.ctrlBtnActive]}
            onPress={toggleShuffleMode}
            activeOpacity={0.7}
          >
            <Ionicons 
              name="shuffle" 
              size={20} 
              color={isShuffle ? c.ink : c.textSubtle} 
            />
            {isShuffle && <View style={styles.ctrlActiveDot} />}
          </TouchableOpacity>

          {/* Prev Track */}
          <TouchableOpacity 
            style={styles.ctrlSkipBtn}
            onPress={handlePrevVideo}
            activeOpacity={0.7}
          >
            <Ionicons name="play-skip-back" size={20} color={c.ink} />
          </TouchableOpacity>

          {/* Master Play/Pause */}
          <TouchableOpacity 
            style={styles.ctrlPlayBtn}
            onPress={handleTogglePlayBtn}
            testID="yt-play-pause"
            activeOpacity={0.8}
          >
            <Ionicons 
              name={ytIsCurrent && isPlaying ? "pause" : "play"} 
              size={22} 
              color="#FFFFFF" 
              style={!(ytIsCurrent && isPlaying) ? { marginLeft: 2 } : null}
            />
          </TouchableOpacity>

          {/* Next Track */}
          <TouchableOpacity 
            style={styles.ctrlSkipBtn}
            onPress={() => handleNextVideo(true)}
            activeOpacity={0.7}
          >
            <Ionicons name="play-skip-forward" size={20} color={c.ink} />
          </TouchableOpacity>

          {/* Loop/Repeat Mode Toggle */}
          <TouchableOpacity 
            style={[styles.ctrlBtn, repeatMode !== 'off' && styles.ctrlBtnActive]}
            onPress={cycleRepeatMode}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons 
              name={repeatMode === 'one' ? "repeat-once" : "repeat"} 
              size={22} 
              color={repeatMode !== 'off' ? c.ink : c.textSubtle} 
            />
            {repeatMode !== 'off' && (
              <View style={styles.repeatBadge}>
                <Text style={styles.repeatBadgeText}>
                  {repeatMode === 'one' ? '1' : 'ALL'}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Everything below the player is hidden in the small window (kept, not removed) */}
      <View
        style={videoOnly ? styles.pipHidden : null}
        onLayout={(e) => {
          belowVideoY.current = e.nativeEvent.layout.y;
        }}
      >
      {/* ── 2. SEARCH BAR & QUICK CHIPS ─────────────────────────────── */}
      <View style={styles.searchSection}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={c.textMuted} style={styles.searchIcon} />
          <TextInput
            testID="yt-search-input"
            placeholder="Search YouTube worship, praise, songs..."
            placeholderTextColor={c.textSubtle}
            value={localSearch}
            onChangeText={(text) => {
              // no search while typing: each one uses part of the day's allowance. Search runs on the search key.
              setLocalSearch(text);
              if (!text.trim()) handleClearSearch();
            }}
            onSubmitEditing={handleSearchSubmit}
            returnKeyType="search"
            style={styles.searchInput}
          />
          {isSearching ? (
            <ActivityIndicator size="small" color={c.ink} style={{ marginRight: 6 }} />
          ) : localSearch ? (
            <TouchableOpacity onPress={handleClearSearch} style={styles.clearBtn}>
              <Ionicons name="close-circle" size={18} color={c.textMuted} />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity 
            style={styles.searchGoBtn} 
            onPress={handleSearchSubmit}
            disabled={isSearching}
          >
            <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Quick Search Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
          {QUICK_SEARCH_CHIPS.map((chip) => {
            const isChipActive = activeChip === chip.id;
            return (
              <TouchableOpacity
                key={chip.id}
                style={[styles.chip, isChipActive && styles.chipActive]}
                onPress={() => handleChipSelect(chip)}
                activeOpacity={0.7}
              >
                <Text style={[styles.chipText, isChipActive && styles.chipTextActive]}>
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* ── 3. RESULTS & UP NEXT SONGS (DIRECTLY BELOW PLAYING VIDEO) ─ */}
      <View
        style={styles.resultsSection}
        onLayout={(e) => {
          resultsY.current = e.nativeEvent.layout.y;
        }}
        testID="yt-results"
      >
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {hasSearched ? `Search Results (${displayVideos.length})` : 'Curated Songs & Up Next'}
          </Text>
          <Text style={styles.sectionSubtitle}>Tap any song to play at top</Text>
        </View>

        {isSearching && displayVideos.length === 0 ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={c.ink} />
            <Text style={styles.loadingText}>Searching YouTube live...</Text>
          </View>
        ) : displayVideos.length === 0 ? (
          <View style={styles.emptyBox} testID={searchProblem ? `yt-problem-${searchProblem}` : 'yt-empty'}>
            <Ionicons name={SEARCH_PROBLEMS[searchProblem || 'none'].icon} size={36} color={c.textSubtle} />
            <Text style={styles.emptyTitle}>{SEARCH_PROBLEMS[searchProblem || 'none'].title(localSearch)}</Text>
            <Text style={styles.emptySub}>{SEARCH_PROBLEMS[searchProblem || 'none'].text}</Text>
          </View>
        ) : (
          <View style={styles.videoList}>
            {displayVideos.map((video, idx) => {
              const isSelected = currentTrack?.youtubeId === video.youtubeId || (!currentTrack && idx === 0);
              return (
                <TouchableOpacity
                  key={`yt-${video.youtubeId || video.id}-${idx}`}
                  style={[styles.videoCard, isSelected && styles.videoCardSelected]}
                  onPress={() => handleSelectVideo(video)}
                  activeOpacity={0.8}
                >
                  {/* Thumbnail with duration badge */}
                  <View style={styles.thumbWrapper} testID="yt-result-picture">
                    <Image 
                      source={{ uri: video.coverUrl || `https://img.youtube.com/vi/${video.youtubeId}/hqdefault.jpg` }}
                      style={styles.thumbImage}
                    />
                    <View style={styles.durationBadge}>
                      <Text style={styles.durationText}>{video.durationFormatted || 'Music'}</Text>
                    </View>
                    {isSelected && isPlaying && (
                      <View style={styles.playingOverlay}>
                        <Ionicons name="volume-high" size={20} color={c.ink} />
                      </View>
                    )}
                  </View>

                  {/* Video Details */}
                  <View style={styles.videoDetails}>
                    <Text style={[styles.videoTitle, isSelected && styles.videoTitleSelected]} numberOfLines={2}>
                      {video.title}
                    </Text>
                    <Text style={styles.videoArtist} numberOfLines={1}>
                      {video.artist || 'YouTube Music'}
                    </Text>
                    {isSelected && (
                      <View style={styles.nowPlayingTag}>
                        <View style={styles.greenPulse} />
                        <Text style={styles.nowPlayingTagText}>PLAYING AT TOP</Text>
                      </View>
                    )}
                  </View>

                  {/* Save to a playlist without playing it first */}
                  {onOpenAddToPlaylist && (
                    <TouchableOpacity
                      style={styles.cardSaveBtn}
                      onPress={() => saveVideoToPlaylist(video)}
                      hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                      accessibilityLabel={`Save ${video.title} to a playlist`}
                      testID={`yt-save-${video.youtubeId}`}
                    >
                      <Ionicons name="bookmark-outline" size={20} color={c.textMuted} />
                    </TouchableOpacity>
                  )}

                  {/* Play Action Icon */}
                  <View style={styles.cardPlayBtn}>
                    <Ionicons 
                      name={isSelected && isPlaying ? "pause-circle" : "play-circle"} 
                      size={28} 
                      color={isSelected ? c.ink : c.textSubtle} 
                    />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* ── 4. CUSTOM YOUTUBE LINK / ID COLLAPSIBLE ─────────────────── */}
      <View style={styles.customSection}>
        <TouchableOpacity 
          style={styles.customHeader}
          onPress={() => setIsCustomExpanded(!isCustomExpanded)}
          activeOpacity={0.8}
        >
          <View style={styles.customHeaderLeft}>
            <Ionicons name="link-outline" size={18} color={c.ink} />
            <Text style={styles.customHeaderText}>Paste Direct YouTube Link or ID</Text>
          </View>
          <Ionicons 
            name={isCustomExpanded ? "chevron-up" : "chevron-down"} 
            size={18} 
            color={c.textMuted} 
          />
        </TouchableOpacity>

        {isCustomExpanded && (
          <View style={styles.customBody}>
            <TextInput
              style={styles.customInput}
              placeholder="e.g. https://www.youtube.com/watch?v=dQ3Cj8-7M3Y"
              placeholderTextColor={c.textSubtle}
              value={inputUrl}
              onChangeText={setInputUrl}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TextInput
              style={styles.customInput}
              placeholder="Song title (optional)"
              placeholderTextColor={c.textSubtle}
              value={videoTitle}
              onChangeText={setVideoTitle}
            />
            <TouchableOpacity 
              style={[styles.loadBtn, !inputUrl.trim() && styles.btnDisabled]} 
              onPress={handleLoadCustom}
              disabled={!inputUrl.trim()}
            >
              <Ionicons name="play" size={16} color="#FFFFFF" />
              <Text style={styles.loadBtnText}>Load &amp; Play at Top</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* YouTube API Services: users agree to YouTube's terms; Google's privacy policy applies */}
      <Text style={styles.youtubeTerms} testID="youtube-terms">
        Videos are provided by YouTube. By using them you agree to the{' '}
        <Text style={styles.youtubeTermsLink} onPress={() => Linking.openURL('https://www.youtube.com/t/terms').catch(() => {})}>
          YouTube Terms of Service
        </Text>
        {' '}and{' '}
        <Text style={styles.youtubeTermsLink} onPress={() => Linking.openURL('https://policies.google.com/privacy').catch(() => {})}>
          Google Privacy Policy
        </Text>
        .
      </Text>
      </View>
    </ScrollView>
  );
}

const makeStyles = (c) => StyleSheet.create({
  // Picture-in-picture: the video alone, edge to edge
  pipScroll: { flex: 1, backgroundColor: '#000000' },
  pipContent: { flexGrow: 1 },
  pipFill: {
    flex: 1,
    margin: 0,
    marginTop: 0,
    marginBottom: 0,
    padding: 0,
    paddingTop: 0,
    paddingBottom: 0,
    paddingHorizontal: 0,
    borderRadius: 0,
    borderWidth: 0,
    borderBottomWidth: 0,
    backgroundColor: '#000000',
    shadowOpacity: 0,
    elevation: 0
  },
  pipHidden: { display: 'none' },
  container: {
    flex: 1,
    backgroundColor: c.bg
  },
  content: {
    paddingBottom: 120
  },

  /* Hero Player */
  heroPlayerSection: {
    backgroundColor: c.surface,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: c.border
  },
  modeSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: c.surfaceAlt,
    borderRadius: 16,
    padding: 3,
    borderWidth: 1,
    borderColor: c.border
  },
  modeTab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    gap: 5
  },
  modeTabActive: {
    backgroundColor: c.inverse
  },
  modeTabText: {
    fontSize: 11,
    color: c.textMuted,
    fontWeight: '700'
  },
  modeTabTextActive: {
    color: '#FFFFFF'
  },
  playerContainer: {
    position: 'relative',
    width: '100%'
  },
  videoPlayerCard: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4
  },
  hiddenVideoCard: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1,
    height: 1,
    opacity: 0.01,
    overflow: 'hidden'
  },
  mp3PlayerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: c.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    zIndex: 10
  },
  mp3PlayerCard: {
    height: (width - 32) * (9 / 16),
    backgroundColor: c.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    position: 'relative',
    overflow: 'hidden'
  },
  hiddenPlayerWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1,
    height: 1,
    opacity: 0.01,
    overflow: 'hidden'
  },
  mp3DiscWrap: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: c.surfaceAlt,
    borderWidth: 2,
    borderColor: c.inverse,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3
  },
  mp3DiscImage: {
    width: 80,
    height: 80,
    borderRadius: 40
  },
  mp3CenterSpindle: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: c.surface,
    borderWidth: 2,
    borderColor: c.inverse
  },
  mp3Info: {
    flex: 1
  },
  mp3Badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 6
  },
  mp3BadgeText: {
    fontSize: 9,
    color: c.ink,
    fontWeight: '800',
    letterSpacing: 0.8
  },
  mp3Title: {
    fontSize: 16,
    fontWeight: '800',
    color: c.text,
    marginBottom: 4
  },
  mp3Artist: {
    fontSize: 13,
    color: c.textMuted
  },
  playingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10
  },
  playingBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12
  },
  livePulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
    marginRight: 8
  },
  playingTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: c.text
  },
  playingArtist: {
    fontSize: 12,
    color: c.textMuted
  },
  playingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  actionIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: c.surfaceAlt,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: c.border
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: c.surface,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 12,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1
  },
  ctrlBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: c.surfaceAlt,
    position: 'relative'
  },
  ctrlBtnActive: {
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.inverse
  },
  ctrlActiveDot: {
    position: 'absolute',
    bottom: 4,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.inverse
  },
  ctrlSkipBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center'
  },
  ctrlPlayBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: c.inverse,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#12141A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4
  },
  repeatBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: c.inverse,
    borderRadius: 6,
    paddingHorizontal: 3,
    paddingVertical: 1
  },
  repeatBadgeText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '900'
  },

  /* Search & Chips */
  searchSection: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 12,
    height: 44,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1
  },
  searchIcon: {
    marginRight: 8
  },
  searchInput: {
    flex: 1,
    color: c.text,
    fontSize: 13,
    height: '100%'
  },
  clearBtn: {
    padding: 4
  },
  searchGoBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: c.inverse,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 6
  },
  chipsScroll: {
    marginTop: 10
  },
  chip: {
    backgroundColor: c.surfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    marginRight: 8
  },
  chipActive: {
    backgroundColor: c.inverse,
    borderColor: c.inverse
  },
  chipText: {
    fontSize: 12,
    color: c.textMuted,
    fontWeight: '600'
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800'
  },

  /* Results / Up Next */
  resultsSection: {
    paddingHorizontal: 16,
    paddingTop: 10
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: c.text,
    letterSpacing: 0.3
  },
  sectionSubtitle: {
    fontSize: 11,
    color: c.textMuted
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: 30
  },
  loadingText: {
    fontSize: 13,
    color: c.textMuted,
    marginTop: 10
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 35
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: c.text,
    marginTop: 10
  },
  emptySub: {
    fontSize: 12,
    color: c.textMuted,
    marginTop: 4
  },
  videoList: {
    gap: 8
  },
  videoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surface,
    borderRadius: 14,
    padding: 8,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1
  },
  videoCardSelected: {
    borderColor: c.inverse,
    backgroundColor: c.surfaceAlt
  },
  thumbWrapper: {
    width: 128, // at least 120×70 (YouTube's rule for pictures that start a video)
    height: 72,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#000'
  },
  thumbImage: {
    width: '100%',
    height: '100%'
  },
  durationBadge: {
    position: 'absolute',
    bottom: 3,
    right: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4
  },
  durationText: {
    color: '#FFF',
    fontSize: 9,
    fontWeight: '700'
  },
  playingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center'
  },
  videoDetails: {
    flex: 1,
    paddingHorizontal: 10
  },
  videoTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: c.text,
    lineHeight: 17
  },
  videoTitleSelected: {
    color: c.ink
  },
  videoArtist: {
    fontSize: 11,
    color: c.textMuted,
    marginTop: 3
  },
  nowPlayingTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4
  },
  greenPulse: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981'
  },
  nowPlayingTagText: {
    fontSize: 9,
    color: '#10B981',
    fontWeight: '800',
    letterSpacing: 0.5
  },
  cardPlayBtn: {
    paddingHorizontal: 4
  },
  cardSaveBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4
  },
  youtubeTerms: {
    color: c.textMuted,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    paddingHorizontal: 24,
    marginTop: 18
  },
  youtubeTermsLink: { color: c.ink, fontWeight: '700', textDecorationLine: 'underline' },

  /* Custom Link Section */
  customSection: {
    marginHorizontal: 16,
    marginTop: 20,
    backgroundColor: c.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1
  },
  customHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14
  },
  customHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  customHeaderText: {
    fontSize: 13,
    fontWeight: '700',
    color: c.text
  },
  customBody: {
    padding: 14,
    paddingTop: 0,
    gap: 10
  },
  customInput: {
    backgroundColor: c.surfaceAlt,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: c.text,
    fontSize: 13,
    borderWidth: 1,
    borderColor: c.border
  },
  loadBtn: {
    backgroundColor: c.inverse,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 10,
    gap: 6
  },
  loadBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800'
  },
  btnDisabled: {
    opacity: 0.5
  }
});

export default React.memo(YouTubeWatchScreen);
