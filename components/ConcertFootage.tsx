import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/colors';
import { BASE_URL } from '../lib/api';
import { useMixVisuals } from '../lib/visuals';

/**
 * Muted YouTube concert footage of the mix's artist, shown above the waveform, or (fill) as the full-screen feed background.
 * Renders nothing when the mix has no footage or the embed fails, so the layout falls back to the plain waveform.
 * The WebView mounts only once the mix has played (battery + data).
 */
export function ConcertFootage({ mixId, playing, height = 200, fill = false }: { mixId: string; playing: boolean; height?: number; fill?: boolean }) {
  const v = useMixVisuals(mixId);
  const insets = useSafeAreaInsets();
  const fillTop = insets.top + 64; // below the feed's filter tabs
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (playing) setStarted(true); }, [playing]);
  useEffect(() => { setStarted(false); setFailed(false); }, [mixId]);

  if (!v || v.videoIds.length === 0 || failed) return null;
  const uri = `${BASE_URL}/embed/yt?ids=${v.videoIds.join(',')}`;
  const label = v.artist ? `LIVE · ${v.artist}` : 'LIVE';

  return (
    <View style={fill ? [StyleSheet.absoluteFill, styles.fillBox] : [styles.box, { height }]} pointerEvents={fill ? 'none' : 'auto'} testID="concert-footage" accessible accessibilityLabel={`Muted concert footage${v.artist ? ` of ${v.artist}` : ''}`}>
      {started ? (
        <WebView
          source={{ uri }}
          style={styles.web}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          scrollEnabled={false}
          pointerEvents="none"
          originWhitelist={['https://*']}
          allowsFullscreenVideo={false}
          javaScriptEnabled
          onError={() => setFailed(true)}
          onHttpError={() => setFailed(true)}
        />
      ) : null}
      {fill ? null : <LinearGradient colors={['transparent', 'rgba(46,16,101,0.85)']} style={styles.scrim} pointerEvents="none" />}
      <View style={[styles.chip, fill && { left: 16, top: fillTop }]} pointerEvents="none">
        <View style={styles.dot} />
        <Text style={styles.chipT} numberOfLines={1}>{label}</Text>
      </View>
      <Text style={[styles.attr, fill && { bottom: undefined, right: 16, top: fillTop + 4 }]} pointerEvents="none">YouTube</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 16, overflow: 'hidden', backgroundColor: Colors.primaryDark + '55', borderWidth: 1, borderColor: Colors.border },
  fillBox: { backgroundColor: 'transparent' },
  web: { flex: 1, backgroundColor: 'transparent' },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 80 },
  chip: { position: 'absolute', left: 8, top: 8, maxWidth: '75%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.primaryLight },
  chipT: { color: '#fff', fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  attr: { position: 'absolute', right: 8, bottom: 8, color: 'rgba(255,255,255,0.6)', fontSize: 10 },
});
