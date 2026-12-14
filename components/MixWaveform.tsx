import React, { useMemo, useRef, useState } from 'react';
import { View, StyleSheet, PanResponder, type LayoutChangeEvent } from 'react-native';
import { Colors } from '../constants/colors';
import type { MixPeaks } from '../lib/peaks';

const BAR = 3;
const GAP = 2;

/**
 * Bar waveform from precomputed peaks. Played part is violet; tap or drag to seek.
 * With no peaks (still loading / failed / video) it renders a plain progress bar, same footprint.
 */
export function MixWaveform({
  data, position, duration, onSeek, height = 44, interactive = true, testID,
}: {
  data: MixPeaks | null;
  position: number;
  duration: number;
  onSeek?: (sec: number) => void;
  height?: number;
  interactive?: boolean;
  testID?: string;
}) {
  const [w, setW] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null); // 0..1 while a finger is down
  // The preview player may report a duration slightly off the 50s the peaks cover; trust the player for seeking.
  const dur = duration > 0 ? duration : data?.duration ?? 0;
  const live = dur > 0 ? Math.min(1, Math.max(0, position / dur)) : 0;
  const frac = scrub ?? live;

  const cbs = useRef({ onSeek, dur, w });
  cbs.current = { onSeek, dur, w };
  const pan = useMemo(() => {
    const at = (x: number) => Math.min(1, Math.max(0, x / Math.max(1, cbs.current.w)));
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => setScrub(at(e.nativeEvent.locationX)),
      onPanResponderMove: (e) => setScrub(at(e.nativeEvent.locationX)),
      onPanResponderRelease: (e) => {
        const f = at(e.nativeEvent.locationX);
        setScrub(null);
        if (cbs.current.dur > 0) cbs.current.onSeek?.(f * cbs.current.dur);
      },
      onPanResponderTerminate: () => setScrub(null),
    });
  }, []);

  const count = Math.max(1, Math.floor((w + GAP) / (BAR + GAP)));
  const bars = useMemo(() => {
    if (!data || !w) return [];
    const p = data.peaks;
    return Array.from({ length: count }, (_, i) => {
      const from = Math.floor((i * p.length) / count);
      const to = Math.max(from + 1, Math.floor(((i + 1) * p.length) / count));
      let m = 0;
      for (let j = from; j < to && j < p.length; j++) if (p[j] > m) m = p[j];
      return m;
    });
  }, [data, count, w]);

  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const a11y = interactive && dur > 0 ? {
    accessible: true, accessibilityRole: 'adjustable' as const, accessibilityLabel: 'Seek in mix',
    accessibilityValue: { min: 0, max: 100, now: Math.round(frac * 100) },
    accessibilityActions: [{ name: 'increment' as const }, { name: 'decrement' as const }],
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => {
      const step = e.nativeEvent.actionName === 'increment' ? 0.05 : -0.05;
      onSeek?.(Math.min(1, Math.max(0, live + step)) * dur);
    },
  } : {};

  return (
    <View
      testID={testID}
      onLayout={onLayout}
      style={{ height, justifyContent: 'center' }}
      {...(interactive ? pan.panHandlers : {})}
      {...a11y}
    >
      {bars.length ? (
        <View style={styles.row} pointerEvents="none">
          {bars.map((v, i) => {
            const played = (i + 0.5) / bars.length <= frac;
            return (
              <View
                key={i}
                style={{
                  width: BAR, marginRight: i === bars.length - 1 ? 0 : GAP, borderRadius: 1.5,
                  height: Math.max(3, v * height),
                  backgroundColor: played ? Colors.primaryLight : Colors.borderLight,
                }}
              />
            );
          })}
        </View>
      ) : (
        <View style={styles.track} pointerEvents="none"><View style={[styles.fill, { width: `${frac * 100}%` }]} /></View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', height: '100%' },
  track: { height: 3, borderRadius: 1.5, backgroundColor: Colors.border, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: Colors.primaryLight },
});
