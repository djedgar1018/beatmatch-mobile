import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useVideoPlayer, type VideoPlayer } from 'expo-video';
import { BASE_URL, apiFetch } from './api';

export interface TrackMark { t: number; title: string }

export interface FeedItem {
  id: string;
  title: string;
  description?: string | null;
  genre?: string | null;
  mediaType: 'audio' | 'video' | 'tiktok';
  thumbnailUrl?: string | null;
  videoStreamUrl?: string;
  previewStreamUrl?: string;
  embedUrl?: string | null;
  sourceUrl?: string | null;
  shareUrl?: string;
  tracklist?: TrackMark[];
  playCount?: number;
  likeCount?: number;
  repostCount?: number;
  pinned?: boolean;
  processingStatus?: string | null;
  likedByMe?: boolean;
  repostedByMe?: boolean;
  dj?: { id: string; name: string; imageUrl?: string | null };
}

export const absUrl = (u?: string | null) => (!u ? undefined : u.startsWith('http') ? u : `${BASE_URL}${u}`);

/** Stream URL for items the native player can play (video file or audio preview). */
export function streamFor(m: FeedItem): string | undefined {
  if (m.mediaType === 'video') return absUrl(m.videoStreamUrl);
  if (m.mediaType === 'audio') return absUrl(m.previewStreamUrl);
  return undefined;
}

interface PlayerCtx {
  player: VideoPlayer;
  current: FeedItem | null;
  playing: boolean;
  position: number;
  duration: number;
  load: (m: FeedItem, opts?: { autoplay?: boolean }) => Promise<void>;
  toggle: () => void;
  pause: () => void;
  seek: (sec: number) => void;
  stop: () => void;
}

const Ctx = createContext<PlayerCtx | null>(null);

/** One shared native player: keeps audio alive in the background, drives the mini-player and the feed. */
export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const player = useVideoPlayer(null, (p) => {
    p.staysActiveInBackground = true;
    p.showNowPlayingNotification = true;
    p.timeUpdateEventInterval = 0.25;
    p.loop = false;
  });
  const [current, setCurrent] = useState<FeedItem | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const counted = useRef<string | null>(null);

  useEffect(() => {
    const subs = [
      player.addListener('playingChange', (e) => setPlaying(e.isPlaying)),
      player.addListener('timeUpdate', (e) => setPosition(e.currentTime)),
      player.addListener('sourceLoad', (e) => setDuration(e.duration || 0)),
      player.addListener('statusChange', () => { if (player.duration) setDuration(player.duration); }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [player]);

  const load = useCallback(async (m: FeedItem, opts?: { autoplay?: boolean }) => {
    const url = streamFor(m);
    setCurrent(m);
    setPosition(0);
    setDuration(0);
    if (!url) { player.pause(); return; }
    try {
      player.replace({
        uri: url,
        metadata: { title: m.title, artist: m.dj?.name, artwork: absUrl(m.thumbnailUrl) },
      });
      if (opts?.autoplay !== false) player.play();
    } catch (_) { /* source failed; UI shows the idle state */ }
    if (counted.current !== m.id) {
      counted.current = m.id;
      apiFetch(`/api/mixes/${m.id}/play`, { method: 'POST', authRequired: false, includeAuthToken: false }).catch(() => {});
    }
  }, [player]);

  const toggle = useCallback(() => { if (player.playing) player.pause(); else player.play(); }, [player]);
  const pause = useCallback(() => player.pause(), [player]);
  const seek = useCallback((s: number) => { player.currentTime = Math.max(0, s); setPosition(Math.max(0, s)); }, [player]);
  const stop = useCallback(() => { player.pause(); setCurrent(null); setPlaying(false); setPosition(0); }, [player]);

  const value = useMemo(() => ({ player, current, playing, position, duration, load, toggle, pause, seek, stop }),
    [player, current, playing, position, duration, load, toggle, pause, seek, stop]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlayer(): PlayerCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePlayer outside PlayerProvider');
  return c;
}

export function fmtTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(r).padStart(2, '0')}`;
}
