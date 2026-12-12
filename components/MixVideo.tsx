import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, Modal, ActivityIndicator, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { WebView } from 'react-native-webview';
import { Colors } from '../constants/colors';
import { BASE_URL, apiFetch } from '../lib/api';
import { plainText } from '../lib/text';

export interface VideoMix {
  id: string;
  title: string;
  description?: string | null;
  mediaType: 'video' | 'tiktok';
  thumbnailUrl?: string | null;
  videoStreamUrl?: string;
  embedUrl?: string | null;
  sourceUrl?: string | null;
  isPublished?: boolean;
}

const abs = (u?: string | null) => (!u ? undefined : u.startsWith('http') ? u : `${BASE_URL}${u}`);

/** Showcase videos (uploaded mp4/mov and TikTok links) from a DJ's mix list. */
export async function fetchVideoMixes(path: string, authRequired: boolean): Promise<VideoMix[]> {
  const res = await apiFetch<any>(path, authRequired ? {} : { authRequired: false, includeAuthToken: false });
  const list: any[] = Array.isArray(res) ? res : Array.isArray(res?.mixes) ? res.mixes : [];
  return list.filter((m) => m.mediaType === 'video' || m.mediaType === 'tiktok');
}

export function MixVideoTile({ mix, onPress, size }: { mix: VideoMix; onPress: () => void; size: number }) {
  const thumb = abs(mix.thumbnailUrl);
  const [failed, setFailed] = useState(false);
  return (
    <TouchableOpacity style={[styles.tile, { width: size }]} onPress={onPress} activeOpacity={0.85}
      accessibilityRole="button" accessibilityLabel={`Play ${plainText(mix.title)}`}>
      <View style={[styles.thumb, { width: size, height: size * 1.25 }]}>
        {thumb && !failed ? (
          <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.thumbEmpty]}>
            <Ionicons name={mix.mediaType === 'tiktok' ? 'logo-tiktok' : 'videocam-outline'} size={28} color={Colors.textMuted} />
          </View>
        )}
        <View style={styles.play}><Ionicons name="play" size={18} color="#fff" /></View>
        {mix.mediaType === 'tiktok' ? (
          <View style={styles.badge}><Ionicons name="logo-tiktok" size={12} color="#fff" /></View>
        ) : null}
      </View>
      <Text style={styles.tileTitle} numberOfLines={2}>{plainText(mix.title)}</Text>
    </TouchableOpacity>
  );
}

function NativePlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; p.play(); });
  return <VideoView player={player} style={styles.media} contentFit="contain" nativeControls fullscreenOptions={{ enable: true }} allowsVideoFrameAnalysis={false} />;
}

function EmbedPlayer({ uri }: { uri: string }) {
  const [loading, setLoading] = useState(true);
  return (
    <View style={styles.media}>
      <WebView
        source={{ uri }}
        style={{ flex: 1, backgroundColor: '#000' }}
        allowsInlineMediaPlayback
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction={false}
        originWhitelist={['https://*.tiktok.com', 'https://*.tiktokcdn.com', 'https://*.tiktokv.com']}
        onLoadEnd={() => setLoading(false)}
        onShouldStartLoadWithRequest={(r) => /^https:\/\/([a-z0-9-]+\.)*(tiktok|tiktokcdn|tiktokv|byteoversea|ibytedtos)\.com\//i.test(r.url) || r.url === 'about:blank'}
      />
      {loading ? <ActivityIndicator style={StyleSheet.absoluteFill} color={Colors.primaryLight} size="large" /> : null}
    </View>
  );
}

export function MixVideoPlayer({ mix, onClose }: { mix: VideoMix | null; onClose: () => void }) {
  if (!mix) return null;
  const stream = abs(mix.videoStreamUrl);
  const embed = mix.embedUrl || undefined;
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.root}>
        <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
          <View style={styles.bar}>
            <Text style={styles.barTitle} numberOfLines={1}>{plainText(mix.title)}</Text>
            <TouchableOpacity onPress={onClose} style={styles.close} accessibilityLabel="Close video" hitSlop={8}>
              <Ionicons name="close" size={24} color="#fff" />
            </TouchableOpacity>
          </View>
          {mix.mediaType === 'video' && stream ? <NativePlayer uri={stream} />
            : mix.mediaType === 'tiktok' && embed ? <EmbedPlayer uri={embed} />
            : (
              <View style={styles.media}>
                <Text style={styles.err}>This video is not available right now.</Text>
              </View>
            )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

/** Horizontal strip of video mixes + the full-screen player. */
export function VideoMixStrip({ items, tileSize = 132 }: { items: VideoMix[]; tileSize?: number }) {
  const [active, setActive] = useState<VideoMix | null>(null);
  useEffect(() => { setActive(null); }, [items.length]);
  return (
    <>
      <FlatList
        data={items}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ gap: 12 }}
        renderItem={({ item }) => <MixVideoTile mix={item} size={tileSize} onPress={() => setActive(item)} />}
      />
      <MixVideoPlayer mix={active} onClose={() => setActive(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  tile: {},
  thumb: { borderRadius: 12, overflow: 'hidden', backgroundColor: Colors.surfaceHigh },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  play: { position: 'absolute', right: 8, bottom: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', left: 8, top: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  tileTitle: { color: Colors.textPrimary, fontSize: 14, marginTop: 8 },
  root: { flex: 1, backgroundColor: '#000' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
  barTitle: { flex: 1, color: '#fff', fontSize: 16, fontWeight: '600' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  media: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  err: { color: Colors.textSecondary, fontSize: 16, textAlign: 'center', padding: 24 },
});
