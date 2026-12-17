import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Image, ActivityIndicator, Share, Alert, ScrollView,
  type ViewToken, type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoView } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { Colors } from '../../constants/colors';
import { BASE_URL, apiFetch } from '../../lib/api';
import { plainText } from '../../lib/text';
import { absUrl, fmtTime, usePlayer, type FeedItem } from '../../lib/player';
import { ConcertFootage } from '../../components/ConcertFootage';

const C = Colors;
type Filter = 'all' | 'video' | 'audio';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'video', label: 'Video' }, { key: 'audio', label: 'Mixes' },
];

/** Deterministic bar heights from the mix id (a visual scrub aid, not measured loudness). */
function barsFor(id: string, n: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    out.push(0.25 + ((h >>> 0) % 1000) / 1000 * 0.75);
  }
  return out;
}

function ScrubBar({ id, position, duration, onSeek }: { id: string; position: number; duration: number; onSeek: (s: number) => void }) {
  const [w, setW] = useState(0);
  const bars = useMemo(() => barsFor(id, 48), [id]);
  const pct = duration > 0 ? Math.min(1, position / duration) : 0;
  const seekAt = (x: number) => { if (w > 0 && duration > 0) onSeek(Math.max(0, Math.min(1, x / w)) * duration); };
  return (
    <View>
      <View
        style={styles.scrub}
        onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => seekAt(e.nativeEvent.locationX)}
        onResponderMove={(e) => seekAt(e.nativeEvent.locationX)}
        accessibilityRole="adjustable" accessibilityLabel="Seek"
      >
        {bars.map((b, i) => (
          <View key={i} style={[styles.bar, { height: 8 + b * 32, backgroundColor: i / bars.length <= pct ? C.primaryLight : 'rgba(255,255,255,0.35)' }]} />
        ))}
      </View>
      <View style={styles.timeRow}>
        <Text style={styles.time}>{fmtTime(position)}</Text>
        <Text style={styles.time}>{duration > 0 ? fmtTime(duration) : '--:--'}</Text>
      </View>
    </View>
  );
}

function RailButton({ icon, label, active, onPress, a11y }: { icon: keyof typeof Ionicons.glyphMap; label?: string; active?: boolean; onPress: () => void; a11y: string }) {
  return (
    <TouchableOpacity style={styles.rail} onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} activeOpacity={0.7}>
      <Ionicons name={icon} size={28} color={active ? C.primaryLight : '#fff'} />
      {label !== undefined ? <Text style={styles.railText}>{label}</Text> : null}
    </TouchableOpacity>
  );
}

function FeedCard({ item, height, active, onChange }: { item: FeedItem; height: number; active: boolean; onChange: (id: string, patch: Partial<FeedItem>) => void }) {
  const p = usePlayer();
  const [audioOnly, setAudioOnly] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [firstFrame, setFirstFrame] = useState(false);
  const isCur = p.current?.id === item.id;
  const thumb = thumbFailed ? undefined : absUrl(item.thumbnailUrl);
  const showVideo = item.mediaType === 'video' && active && isCur && !audioOnly;
  const playError = isCur ? p.error : null;
  useEffect(() => { if (!showVideo) setFirstFrame(false); }, [showVideo]);
  useEffect(() => { setThumbFailed(false); }, [item.thumbnailUrl]);
  const title = plainText(item.title);

  const act = async (kind: 'like' | 'repost') => {
    const on = kind === 'like' ? item.likedByMe : item.repostedByMe;
    const cKey = kind === 'like' ? 'likeCount' : 'repostCount';
    const fKey = kind === 'like' ? 'likedByMe' : 'repostedByMe';
    onChange(item.id, { [fKey]: !on, [cKey]: Math.max(0, (item[cKey] || 0) + (on ? -1 : 1)) } as Partial<FeedItem>);
    try {
      await apiFetch(`/api/mixes/${item.id}/${kind}`, { method: on ? 'DELETE' : 'POST' });
    } catch (e: any) {
      onChange(item.id, { [fKey]: on, [cKey]: item[cKey] || 0 } as Partial<FeedItem>);
      if (e?.message === 'Unauthorized') {
        Alert.alert('Sign in to continue', `Sign in to ${kind} mixes.`, [{ text: 'Not now', style: 'cancel' }, { text: 'Sign in', onPress: () => router.push('/auth') }]);
      }
    }
  };

  const share = () => Share.share({ message: `${title} by ${item.dj?.name || 'a DJ'} on Mix Match\n${BASE_URL}/m/${item.id}`, url: `${BASE_URL}/m/${item.id}` }).catch(() => {});
  const tap = () => { if (isCur) p.toggle(); else p.load(item); };
  const tags = (item.genre || '').split(/[,/]/).map((g) => plainText(g)).filter(Boolean).slice(0, 3);

  return (
    <View style={[styles.card, { height }]}>
      <View style={StyleSheet.absoluteFill}>
        {/* Poster: a frame from the mix's own video. It stays up under the player until the first video frame renders. */}
        {showVideo && firstFrame ? null : (
          <View style={[StyleSheet.absoluteFill, styles.art]}>
            {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setThumbFailed(true)} accessibilityIgnoresInvertColors /> : null}
            {!thumb || item.mediaType === 'audio' ? <Ionicons name={item.mediaType === 'audio' || audioOnly ? 'musical-notes' : 'videocam-outline'} size={64} color={C.primaryLight} /> : null}
          </View>
        )}
        {showVideo ? (
          <VideoView player={p.player} style={[StyleSheet.absoluteFill, { opacity: firstFrame ? 1 : 0 }]} contentFit="contain" nativeControls={false} allowsVideoFrameAnalysis={false} onFirstFrameRender={() => setFirstFrame(true)} />
        ) : null}
        {item.mediaType === 'audio' && active ? <ConcertFootage mixId={item.id} playing={isCur && p.playing} fill /> : null}
      </View>
      <>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} activeOpacity={1} onPress={tap} accessibilityLabel={isCur && p.playing ? 'Pause' : 'Play'}>
          {!(isCur && p.playing) ? <View style={styles.centerPlay}><Ionicons name="play" size={32} color="#fff" /></View> : null}
        </TouchableOpacity>
      </>
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.75)']} style={styles.scrim} pointerEvents="none" />
      {playError ? (
        <View style={styles.errBanner} accessibilityRole="alert">
          <Ionicons name="alert-circle" size={20} color="#fff" />
          <Text style={styles.errText} numberOfLines={2}>Couldn't play this mix.</Text>
          <TouchableOpacity style={styles.errBtn} onPress={p.retry} accessibilityRole="button" accessibilityLabel="Retry playback">
            <Text style={styles.errBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.railCol}>
        <TouchableOpacity style={styles.avatarBtn} onPress={() => item.dj && router.push(`/dj/${item.dj.id}`)} accessibilityLabel={`Open ${item.dj?.name || 'DJ'} profile`}>
          {item.dj?.imageUrl ? <Image source={{ uri: absUrl(item.dj.imageUrl) }} style={styles.avatar} /> : (
            <View style={[styles.avatar, { alignItems: 'center', justifyContent: 'center', backgroundColor: C.primaryDark }]}>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>{(item.dj?.name || 'D').charAt(0).toUpperCase()}</Text>
            </View>
          )}
        </TouchableOpacity>
        <RailButton icon={item.likedByMe ? 'heart' : 'heart-outline'} active={item.likedByMe} label={String(item.likeCount || 0)} onPress={() => act('like')} a11y={item.likedByMe ? 'Unlike' : 'Like'} />
        <RailButton icon="repeat" active={item.repostedByMe} label={String(item.repostCount || 0)} onPress={() => act('repost')} a11y={item.repostedByMe ? 'Remove repost' : 'Repost'} />
        <RailButton icon="share-outline" onPress={share} a11y="Share" />
        {item.mediaType === 'video' ? (
          <RailButton icon={audioOnly ? 'videocam-outline' : 'headset-outline'} onPress={() => setAudioOnly((v) => !v)} a11y={audioOnly ? 'Show video' : 'Audio only'} />
        ) : null}
      </View>

      <View style={styles.info}>
        <TouchableOpacity onPress={() => item.dj && router.push(`/dj/${item.dj.id}`)} style={{ minHeight: 24 }}>
          <Text style={styles.dj} numberOfLines={1}>{item.dj?.name || 'DJ'}</Text>
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={2}>{title}</Text>
        <View style={styles.metaRow}>
          {tags.map((t) => (<View key={t} style={styles.tag}><Text style={styles.tagText}>{t}</Text></View>))}
          <Ionicons name="play-outline" size={14} color="#ddd" />
          <Text style={styles.plays}>{item.playCount || 0} plays</Text>
        </View>
        {item.mediaType === 'audio' ? <Text style={styles.note}>Preview. Buy the full mix on the DJ profile.</Text> : null}
        {(item.tracklist?.length ?? 0) > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginTop: 8 }}>
            {item.tracklist!.map((t, i) => (
              <TouchableOpacity key={i} style={styles.track} hitSlop={{ top: 6, bottom: 6 }}
                onPress={() => { if (!isCur) p.load(item); p.seek(t.t); }} accessibilityLabel={`Jump to ${t.title} at ${fmtTime(t.t)}`}>
                <Text style={styles.trackTime}>{fmtTime(t.t)}</Text>
                <Text style={styles.trackTitle} numberOfLines={1}>{plainText(t.title)}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : null}
        <>
          <View style={{ marginTop: 12 }}>
            <ScrubBar id={item.id} position={isCur ? p.position : 0} duration={isCur ? p.duration : 0} onSeek={(s) => { if (!isCur) p.load(item); p.seek(s); }} />
          </View>
        </>
      </View>
    </View>
  );
}

export default function FeedScreen() {
  const p = usePlayer();
  const focused = useIsFocused();
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<FeedItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [h, setH] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const fetching = useRef(false);

  const load = useCallback(async (reset: boolean, cur: string | null) => {
    if (fetching.current) return;
    fetching.current = true;
    if (reset) { setLoading(true); setError(''); }
    try {
      const q = `?type=${filter}&limit=8${!reset && cur ? `&cursor=${encodeURIComponent(cur)}` : ''}`;
      const res = await apiFetch<{ items: FeedItem[]; nextCursor: string | null }>(`/api/mixes/feed${q}`);
      setItems((prev) => (reset ? res.items : [...prev, ...res.items]));
      setCursor(res.nextCursor);
    } catch (e: any) {
      if (reset) setError(e?.message === 'Unauthorized' ? 'Sign in to see the feed.' : ('Could not load the feed. Pull down or tap Try again.'));
    } finally { fetching.current = false; setLoading(false); }
  }, [filter]);

  useEffect(() => { setItems([]); setActiveId(null); load(true, null); }, [filter, load]);

  const viewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const v = viewableItems.find((x) => x.isViewable);
    if (v) setActiveId((v.item as FeedItem).id);
  });

  const active = items.find((i) => i.id === activeId) || null;
  useEffect(() => {
    if (!focused || !active) return;
    if (p.current?.id !== active.id) p.load(active);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, focused]);

  const patch = useCallback((id: string, part: Partial<FeedItem>) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...part } : i))), []);

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.filters} pointerEvents="box-none">
        <View style={styles.filterRow}>
          {FILTERS.map((f) => (
            <TouchableOpacity key={f.key} style={[styles.filter, filter === f.key && styles.filterOn]} onPress={() => setFilter(f.key)} accessibilityRole="button" accessibilityState={{ selected: filter === f.key }}>
              <Text style={[styles.filterText, filter === f.key && { color: '#fff' }]}>{f.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </SafeAreaView>
      <View style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        {loading ? <ActivityIndicator color={C.primaryLight} size="large" style={{ marginTop: 120 }} />
          : error ? (
            <View style={styles.empty}>
              <Ionicons name="cloud-offline-outline" size={48} color={C.textMuted} />
              <Text style={styles.emptyTitle}>{error}</Text>
              <TouchableOpacity style={styles.cta} onPress={() => load(true, null)}><Text style={styles.ctaText}>Try again</Text></TouchableOpacity>
            </View>
          ) : items.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="musical-notes-outline" size={48} color={C.textMuted} />
              <Text style={styles.emptyTitle}>Nothing here yet</Text>
              <Text style={styles.emptyText}>New mixes and videos from DJs show up here as soon as they are published.</Text>
              <TouchableOpacity style={styles.cta} onPress={() => router.push('/(tabs)')}><Text style={styles.ctaText}>Find DJs</Text></TouchableOpacity>
            </View>
          ) : h > 0 ? (
            <FlatList
              data={items}
              keyExtractor={(i) => i.id}
              pagingEnabled
              snapToInterval={h}
              decelerationRate="fast"
              showsVerticalScrollIndicator={false}
              onViewableItemsChanged={viewable.current}
              viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
              getItemLayout={(_, i) => ({ length: h, offset: h * i, index: i })}
              onEndReachedThreshold={1.5}
              onEndReached={() => { if (cursor) load(false, cursor); }}
              windowSize={3}
              renderItem={({ item }) => <FeedCard item={item} height={h} active={item.id === activeId} onChange={patch} />}
            />
          ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  filters: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  filter: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  filterOn: { backgroundColor: C.primary },
  filterText: { color: '#ddd', fontSize: 14, fontWeight: '600' },
  card: { backgroundColor: '#000', overflow: 'hidden' },
  art: { backgroundColor: C.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  errBanner: { position: 'absolute', left: 16, right: 16, top: '28%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, paddingRight: 4, minHeight: 52, borderRadius: 14, backgroundColor: C.primaryDark },
  errText: { flex: 1, color: '#fff', fontSize: 14, fontWeight: '600' },
  errBtn: { minHeight: 44, minWidth: 64, paddingHorizontal: 12, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  errBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  centerPlay: { width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '55%' },
  railCol: { position: 'absolute', right: 8, bottom: 180, alignItems: 'center', gap: 4 },
  rail: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  railText: { color: '#fff', fontSize: 12, fontWeight: '600', marginTop: 2 },
  avatarBtn: { width: 48, height: 48, marginBottom: 8, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: '#fff' },
  info: { position: 'absolute', left: 16, right: 72, bottom: 16 },
  dj: { color: '#fff', fontSize: 16, fontWeight: '700' },
  title: { color: '#fff', fontSize: 20, fontWeight: '700', marginTop: 4 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  tag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, backgroundColor: 'rgba(139,92,246,0.35)' },
  tagText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  plays: { color: '#ddd', fontSize: 12 },
  note: { color: '#ddd', fontSize: 12, marginTop: 4 },
  track: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: 220, paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.16)' },
  trackTime: { color: C.primaryLight, fontSize: 12, fontWeight: '700' },
  trackTitle: { color: '#fff', fontSize: 12, flexShrink: 1 },
  scrub: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48 },
  bar: { width: 3, borderRadius: 2 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  time: { color: '#ddd', fontSize: 12 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emptyTitle: { color: C.textPrimary, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: C.textSecondary, fontSize: 14, textAlign: 'center' },
  cta: { minHeight: 48, paddingHorizontal: 24, borderRadius: 12, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  ctaText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
