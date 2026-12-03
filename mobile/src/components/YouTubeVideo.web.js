// The YouTube player for the website and the computer app: the official YouTube
// IFrame Player, with the same props and controls the phone player has.
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

const STATES = { '-1': 'unstarted', 0: 'ended', 1: 'playing', 2: 'paused', 3: 'buffering', 5: 'video cued' };

let apiPromise = null;
function loadYouTubeApi() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve) => {
      const before = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof before === 'function') before();
        resolve(window.YT);
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    });
  }
  return apiPromise;
}

const YouTubeVideo = forwardRef(function YouTubeVideo(
  { videoId, play, width, height, onReady, onChangeState, onError },
  ref
) {
  const holder = useRef(null);
  const player = useRef(null);
  const ready = useRef(false);
  const handlers = useRef({ onReady, onChangeState, onError, play });
  handlers.current = { onReady, onChangeState, onError, play };

  useImperativeHandle(ref, () => ({
    playVideo: () => player.current && player.current.playVideo(),
    pauseVideo: () => player.current && player.current.pauseVideo(),
    seekTo: (seconds, allowSeekAhead = true) => player.current && player.current.seekTo(seconds, allowSeekAhead),
    getCurrentTime: async () => (player.current ? player.current.getCurrentTime() : 0),
    getDuration: async () => (player.current ? player.current.getDuration() : 0)
  }));

  // Make the player once
  useEffect(() => {
    let gone = false;
    loadYouTubeApi()
      .then((YT) => {
        if (gone || !holder.current) return;
        const spot = document.createElement('div');
        holder.current.appendChild(spot);
        player.current = new YT.Player(spot, {
          width: '100%',
          height: '100%',
          videoId: videoId || undefined,
          playerVars: { playsinline: 1, rel: 0, cc_lang_pref: 'en', origin: window.location.origin },
          events: {
            onReady: () => {
              ready.current = true;
              if (handlers.current.play) player.current.playVideo();
              if (handlers.current.onReady) handlers.current.onReady();
            },
            onStateChange: (e) => handlers.current.onChangeState && handlers.current.onChangeState(STATES[e.data] || String(e.data)),
            onError: (e) => handlers.current.onError && handlers.current.onError(e.data)
          }
        });
      })
      .catch(() => {});
    return () => {
      gone = true;
      ready.current = false;
      try {
        if (player.current) player.current.destroy();
      } catch {}
      player.current = null;
    };
  }, []);

  // A new video
  useEffect(() => {
    if (!ready.current || !player.current || !videoId) return;
    if (handlers.current.play) player.current.loadVideoById(videoId);
    else player.current.cueVideoById(videoId);
  }, [videoId]);

  // Play or pause
  useEffect(() => {
    if (!ready.current || !player.current) return;
    if (play) player.current.playVideo();
    else player.current.pauseVideo();
  }, [play]);

  return <div ref={holder} style={{ width: width || '100%', height: height || '100%', background: '#000' }} />;
});

export default YouTubeVideo;
