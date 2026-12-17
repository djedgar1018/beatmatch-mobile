import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useVideoPlayer, type VideoPlayer } from 'expo-video';
import { BASE_URL, apiFetch } from './api';
import { getStoredAuthUser } from './auth';

export interface TrackMark { t: number; title: string }

export interface FeedItem {
  id: string;
  title: string;
  description?: string | null;
  genre?: string | null;
  mediaType: 'audio' | 'video';
  thumbnailUrl?: string | null;
  videoStreamUrl?: string;
  previewStreamUrl?: string;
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
  djId?: string;
  /** Set by the player when the owner is hearing the whole mix instead of the 50s preview. */
  fullLength?: boolean;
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
  /** Set when the current source fails to load or play; cleared by load/retry. */
  error: string | null;
  retry: () => void;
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
  const [error, setError] = useState<string | null>(null);
  const counted = useRef<string | null>(null);
  const ended = useRef(false);

  useEffect(() => {
    const subs = [
      player.addListener('playingChange', (e) => { setPlaying(e.isPlaying); if (e.isPlaying) ended.current = false; }),
      player.addListener('timeUpdate', (e) => setPosition(e.currentTime)),
      player.addListener('sourceLoad', (e) => setDuration(e.duration || 0)),
      player.addListener('playToEnd', () => { ended.current = true; }),
      player.addListener('statusChange', (e) => {
        if (player.duration) setDuration(player.duration);
        if (e.status === 'error') setError(e.error?.message || 'This mix could not be played.');
        else if (e.status === 'readyToPlay') setError(null);
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [player]);

  const loadSeq = useRef(0);
  const pendingSeek = useRef<number | null>(null);

  const load = useCallback(async (m: FeedItem, opts?: { autoplay?: boolean }) => {
    const seq = ++loadSeq.current;
    pendingSeek.current = null;
    ended.current = false;
    setError(null);
    let url = streamFor(m);
    setCurrent(m);
    setPosition(0);
    setDuration(0);
    // Your own audio mix plays end to end; everyone else's stays a 50s preview.
    const ownerId = m.dj?.id ?? m.djId;
    if (m.mediaType === 'audio' && ownerId) {
      const me = await getStoredAuthUser().catch(() => null);
      if (me?.id && me.id === ownerId) {
        try {
          const full = await apiFetch<{ url: string }>(`/api/mixes/${m.id}/full`);
          if (full?.url) { url = full.url; if (seq === loadSeq.current) setCurrent({ ...m, fullLength: true }); }
        } catch (_) { /* fall back to the preview */ }
      }
      if (seq !== loadSeq.current) return; // a newer tap won
    }
    if (!url) { player.pause(); setError('This mix is not available right now.'); return; }
    try {
      player.replace({
        uri: url,
        metadata: { title: m.title, artist: m.dj?.name, artwork: absUrl(m.thumbnailUrl) },
      });
      if (pendingSeek.current != null) { player.currentTime = pendingSeek.current; pendingSeek.current = null; }
      if (opts?.autoplay !== false) player.play();
    } catch (e: any) { setError(e?.message || 'This mix could not be played.'); }
    if (counted.current !== m.id) {
      counted.current = m.id;
      apiFetch(`/api/mixes/${m.id}/play`, { method: 'POST', authRequired: false, includeAuthToken: false }).catch(() => {});
    }
  }, [player]);

  const toggle = useCallback(() => {
    if (player.playing) { player.pause(); return; }
    // A finished clip stays parked at its end; rewind so tapping play replays it.
    if (ended.current || (player.duration > 0 && player.currentTime >= player.duration - 0.25)) {
      ended.current = false;
      player.currentTime = 0;
      setPosition(0);
    }
    player.play();
  }, [player]);
  const retry = useCallback(() => { if (current) load(current.fullLength ? { ...current, fullLength: undefined } : current); }, [current, load]);
  const pause = useCallback(() => player.pause(), [player]);
  const seek = useCallback((s: number) => {
    const t = Math.max(0, s);
    pendingSeek.current = t; // applied after an in-flight load swaps the source
    player.currentTime = t;
    setPosition(t);
  }, [player]);
  const stop = useCallback(() => { player.pause(); setCurrent(null); setPlaying(false); setPosition(0); setError(null); }, [player]);

  const value = useMemo(() => ({ player, current, playing, position, duration, error, retry, load, toggle, pause, seek, stop }),
    [player, current, playing, position, duration, error, retry, load, toggle, pause, seek, stop]);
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
