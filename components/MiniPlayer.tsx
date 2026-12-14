import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/colors';
import { plainText } from '../lib/text';
import { absUrl, usePlayer } from '../lib/player';
import { peakAt, useMixPeaks } from '../lib/peaks';
import { MixWaveform } from './MixWaveform';
import { LiveMeter } from './LiveMeter';

/** Persistent mini-player; audio keeps playing while browsing and with the screen locked. */
export function MiniPlayer({ bottom }: { bottom: number }) {
  const p = usePlayer();
  const m = p.current;
  const peaks = useMixPeaks(m?.id, { full: !!m?.fullLength, enabled: m?.mediaType === 'audio' });
  if (!m) return null;
  const thumb = absUrl(m.thumbnailUrl);
  return (
    <View style={[styles.wrap, { bottom }]}>
      <View style={styles.row}>
        <View style={styles.art}>
          {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} /> : <Ionicons name="musical-notes" size={20} color={Colors.primaryLight} />}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{plainText(m.title)}</Text>
          <Text style={styles.sub} numberOfLines={1}>{m.dj?.name || 'Mix Match'}</Text>
        </View>
        {peaks ? <LiveMeter level={peakAt(peaks, p.position, p.duration)} active={p.playing} /> : null}
        <TouchableOpacity style={styles.btn} onPress={() => p.seek(Math.max(0, p.position - 15))} accessibilityLabel="Back 15 seconds">
          <Ionicons name="play-back" size={20} color={Colors.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.btn} onPress={p.toggle} accessibilityLabel={p.playing ? 'Pause' : 'Play'}>
          <Ionicons name={p.playing ? 'pause' : 'play'} size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.btn} onPress={p.stop} accessibilityLabel="Close player">
          <Ionicons name="close" size={20} color={Colors.textSecondary} />
        </TouchableOpacity>
      </View>
      <View style={styles.wave}>
        <MixWaveform data={peaks} position={p.position} duration={p.duration} onSeek={p.seek} height={24} testID="mini-wave" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 8, right: 8, backgroundColor: Colors.surfaceHigh, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 4, minHeight: 56 },
  art: { width: 40, height: 40, borderRadius: 8, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  title: { color: Colors.textPrimary, fontSize: 14, fontWeight: '600' },
  sub: { color: Colors.textSecondary, fontSize: 12 },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  wave: { paddingHorizontal: 12, paddingBottom: 6 },
});
