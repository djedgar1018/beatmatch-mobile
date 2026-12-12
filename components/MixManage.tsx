import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, Modal, TouchableOpacity, TextInput, Switch, ScrollView, ActivityIndicator,
  KeyboardAvoidingView, Platform, Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors as C } from '../constants/colors';
import { apiFetch, BASE_URL } from '../lib/api';
import { plainText } from '../lib/text';
import ShareSheet from './ShareSheet';
import { fmtTime, type FeedItem, type TrackMark } from '../lib/player';
import { StatusBadge, statusKind } from './StatusBadge';

type Row = { time: string; title: string };

const toRow = (t: TrackMark): Row => ({ time: fmtTime(t.t), title: t.title });

/** "1:02:30", "12:05", "45" to seconds, or null when not a time. */
export function parseTime(s: string): number | null {
  const parts = s.trim().split(':');
  if (!parts.length || parts.length > 3 || parts.some((p) => !/^\d{1,2}$/.test(p) && !(parts.length === 1 && /^\d+$/.test(p)))) return null;
  const n = parts.map(Number);
  return n.reduce((acc, v) => acc * 60 + v, 0);
}

interface Props {
  mix: (FeedItem & { price?: number | string }) | null;
  pinnedCount: number;
  onClose: () => void;
  onSaved: () => void;
  onWatch: (m: FeedItem) => void;
}

/** Per-mix management sheet: pin to profile, edit tracklist, copy share link, preview. */
export function MixManage({ mix, pinnedCount, onClose, onSaved, onWatch }: Props) {
  const [pinned, setPinned] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!mix) return;
    setPinned(!!mix.pinned);
    setRows((mix.tracklist || []).map(toRow));
    setErr('');
  }, [mix]);

  if (!mix) return null;
  const pinFull = !mix.pinned && pinnedCount >= 3;

  const save = async () => {
    setErr('');
    const tl: TrackMark[] = [];
    for (const r of rows) {
      if (!r.time.trim() && !r.title.trim()) continue;
      const t = parseTime(r.time);
      if (t === null || !r.title.trim()) { setErr('Each track needs a time like 12:30 and a name.'); return; }
      tl.push({ t, title: r.title.trim() });
    }
    tl.sort((a, b) => a.t - b.t);
    setBusy(true);
    try {
      await apiFetch(`/api/mixes/${mix.id}`, { method: 'PATCH', body: JSON.stringify({ pinned, tracklist: tl }) });
      onSaved();
      onClose();
    } catch (e: any) {
      setErr(e?.message === 'Unauthorized' ? 'Your session expired. Please sign in again.' : (e?.message || 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.h1} numberOfLines={1}>{plainText(mix.title)}</Text>
              <View style={{ marginTop: 4 }}><StatusBadge kind={statusKind(mix.processingStatus)} /></View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.close} accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={C.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8 }} keyboardShouldPersistTaps="handled">
            <View style={styles.statsRow}>
              <Stat icon="play" n={mix.playCount || 0} label="Plays" />
              <Stat icon="heart" n={mix.likeCount || 0} label="Likes" />
              <Stat icon="repeat" n={mix.repostCount || 0} label="Reposts" />
            </View>

            <View style={styles.actions}>
              {mix.mediaType !== 'audio' ? (
                <TouchableOpacity style={styles.action} onPress={() => onWatch(mix)}>
                  <Ionicons name="play-circle-outline" size={20} color={C.primaryLight} />
                  <Text style={styles.actionText}>Watch</Text>
                </TouchableOpacity>
              ) : null}
              <ShareSheet visible={shareOpen} onClose={() => setShareOpen(false)} mixId={mix.id} title={plainText(mix.title)} />
              <TouchableOpacity style={styles.action} onPress={() => setShareOpen(true)}>
                <Ionicons name="share-outline" size={20} color={C.primaryLight} />
                <Text style={styles.actionText}>Share link</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.pinRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Pin to my profile</Text>
                <Text style={styles.help}>{pinFull ? 'You already have 3 pinned. Unpin one first.' : 'Pinned sets show first on your profile. Up to 3.'}</Text>
              </View>
              <Switch value={pinned} onValueChange={setPinned} disabled={pinFull && !pinned} trackColor={{ true: C.primary, false: C.border }} />
            </View>

            <>
              <>
                <Text style={styles.label}>Tracklist</Text>
                <Text style={styles.help}>Listeners tap a track to jump to it. Use the time it starts, like 12:30.</Text>
                {rows.map((r, i) => (
                  <View key={i} style={styles.trackRow}>
                    <TextInput style={[styles.input, { width: 84, textAlign: 'center' }]} value={r.time} placeholder="0:00" placeholderTextColor={C.placeholder}
                      onChangeText={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, time: v } : x)))} keyboardType="numbers-and-punctuation" />
                    <TextInput style={[styles.input, { flex: 1 }]} value={r.title} placeholder="Artist - Track" placeholderTextColor={C.placeholder}
                      onChangeText={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, title: v } : x)))} />
                    <TouchableOpacity style={styles.rm} onPress={() => setRows(rows.filter((_, j) => j !== i))} accessibilityLabel="Remove track">
                      <Ionicons name="remove-circle-outline" size={22} color={C.textMuted} />
                    </TouchableOpacity>
                  </View>
                ))}
                <TouchableOpacity style={styles.addRow} onPress={() => setRows([...rows, { time: '', title: '' }])}>
                  <Ionicons name="add" size={20} color={C.primaryLight} />
                  <Text style={styles.actionText}>Add track</Text>
                </TouchableOpacity>
              </>
            </>

            {err ? <Text style={styles.err}>{err}</Text> : null}
            <TouchableOpacity style={[styles.save, busy && { opacity: 0.6 }]} onPress={save} disabled={busy}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save changes</Text>}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function Stat({ icon, n, label }: { icon: keyof typeof Ionicons.glyphMap; n: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={16} color={C.primaryLight} />
      <Text style={styles.statN}>{n.toLocaleString()}</Text>
      <Text style={styles.statL}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12 },
  h1: { color: C.textPrimary, fontSize: 24, fontWeight: '700' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  statsRow: { flexDirection: 'row', gap: 12, marginTop: 8 },
  stat: { flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: 12, paddingVertical: 12, alignItems: 'center', gap: 4 },
  statN: { color: C.textPrimary, fontSize: 20, fontWeight: '700' },
  statL: { color: C.textSecondary, fontSize: 12 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 16 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: C.primaryLight },
  actionText: { color: C.primaryLight, fontSize: 14, fontWeight: '600' },
  pinRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 24, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: 12, padding: 16 },
  rowTitle: { color: C.textPrimary, fontSize: 16, fontWeight: '600' },
  help: { color: C.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 4 },
  label: { color: C.textPrimary, fontSize: 16, fontWeight: '600', marginTop: 24 },
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  input: { backgroundColor: C.inputBg, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 10, color: C.textPrimary, paddingHorizontal: 12, minHeight: 44, fontSize: 16 },
  rm: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginTop: 8 },
  err: { color: C.error, fontSize: 14, marginTop: 16 },
  save: { marginTop: 24, backgroundColor: C.primary, borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
