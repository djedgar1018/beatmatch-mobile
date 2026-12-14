import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Colors } from '../constants/colors';

const WEIGHTS = [0.7, 1, 0.85, 0.95, 0.6]; // each bar follows the level a little differently
const MAX_H = 20;

function Bar({ level, weight, active, still }: { level: number; weight: number; active: boolean; still: boolean }) {
  const h = useSharedValue(4);
  useEffect(() => {
    const target = active ? 4 + Math.min(1, level * weight) * (MAX_H - 4) : 4;
    h.value = still ? (active ? 4 + 0.5 * (MAX_H - 4) * weight : 4) : withTiming(target, { duration: 220 });
  }, [level, weight, active, still, h]);
  const style = useAnimatedStyle(() => ({ height: h.value }));
  return <Animated.View style={[styles.bar, style]} />;
}

/** Tiny bar meter driven by the waveform peak under the playhead. Static when reduce-motion is on. */
export function LiveMeter({ level, active }: { level: number; active: boolean }) {
  const still = useReducedMotion();
  return (
    <View style={styles.wrap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {WEIGHTS.map((w, i) => <Bar key={i} level={level} weight={w} active={active} still={still} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: MAX_H, flexDirection: 'row', alignItems: 'center', gap: 2, width: 22, justifyContent: 'center' },
  bar: { width: 3, borderRadius: 1.5, backgroundColor: Colors.primaryLight },
});
