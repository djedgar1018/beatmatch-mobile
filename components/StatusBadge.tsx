import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors as C } from '../constants/colors';

type Kind = 'ready' | 'processing' | 'failed' | 'pinned';

const META: Record<Kind, { icon: keyof typeof Ionicons.glyphMap; label: string; fg: string; bg: string }> = {
  ready: { icon: 'checkmark-circle', label: 'Live', fg: C.success, bg: C.successBg },
  processing: { icon: 'time', label: 'Processing', fg: C.warning, bg: C.warningBg },
  failed: { icon: 'alert-circle', label: 'Failed', fg: C.error, bg: C.errorBg },
  pinned: { icon: 'pin', label: 'Pinned', fg: C.primaryLight, bg: C.primaryMuted },
};

/** Maps the server's processingStatus (null/undefined means live) to a badge kind. */
export function statusKind(s?: string | null): Kind {
  const v = (s || 'ready').toLowerCase();
  if (v === 'failed' || v === 'error') return 'failed';
  if (v === 'processing' || v === 'pending' || v === 'uploading') return 'processing';
  return 'ready';
}

export function StatusBadge({ kind, compact }: { kind: Kind; compact?: boolean }) {
  const m = META[kind];
  return (
    <View style={[styles.badge, { backgroundColor: m.bg }]} accessibilityLabel={m.label}>
      <Ionicons name={m.icon} size={12} color={m.fg} />
      {compact ? null : <Text style={[styles.text, { color: m.fg }]}>{m.label}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 24, borderRadius: 12, alignSelf: 'flex-start' },
  text: { fontSize: 12, fontWeight: '600' },
});
