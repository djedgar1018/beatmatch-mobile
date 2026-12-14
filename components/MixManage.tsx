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
import { fmtTime, usePlayer, type FeedItem, type TrackMark } from '../lib/player';
import { peakAt, useMixPeaks } from '../lib/peaks';
import { useMixVisuals, saveMixVisuals } from '../lib/visuals';
import { useQueryClient } from '@tanstack/react-query';
import { ConcertFootage } from './ConcertFootage';
import { MixWaveform } from './MixWaveform';
import { LiveMeter } from './LiveMeter';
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
  const p = usePlayer();
  // My Mixes has no mini player, so closing the sheet stops this mix instead of leaving it playing with no controls.
  const close = () => { if (mix && p.current?.id === mix.id) p.stop(); onClose(); };
  const [pinned, setPinned] = useState(false);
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
      close();
    } catch (e: any) {
      setErr(e?.message === 'Unauthorized' ? 'Your session expired. Please sign in again.' : (e?.message || 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.h1} numberOfLines={1}>{plainText(mix.title)}</Text>
              <View style={{ marginTop: 4 }}><StatusBadge kind={statusKind(mix.processingStatus)} /></View>
            </View>
            <TouchableOpacity onPress={close} style={styles.close} accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={C.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8 }} keyboardShouldPersistTaps="handled">
            <View style={styles.statsRow}>
              <Stat icon="play" n={mix.playCount || 0} label="Plays" />
              <Stat icon="heart" n={mix.likeCount || 0} label="Likes" />
              <Stat icon="repeat" n={mix.repostCount || 0} label="Reposts" />
            </View>

            {mix.mediaType === 'audio' ? <OwnerListen mix={mix} p={p} /> : null}

            <View style={styles.actions}>
              {mix.mediaType !== 'audio' ? (
                <TouchableOpacity style={styles.action} onPress={() => onWatch(mix)}>
                  <Ionicons name="play-circle-outline" size={20} color={C.primaryLight} />
                  <Text style={styles.actionText}>Watch</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.action} onPress={() => Share.share({ message: `${plainText(mix.title)} on Mix-Match`, url: `${BASE_URL}/m/${mix.id}` })}>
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

            {mix.mediaType === 'audio' ? <FootageSection mixId={mix.id} /> : null}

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

/** Owner sets the artist and YouTube links whose muted concert clips play behind the mix. Saves on its own button. */
function FootageSection({ mixId }: { mixId: string }) {
  const qc = useQueryClient();
  const v = useMixVisuals(mixId);
  const [artist, setArtist] = useState('');
  const [links, setLinks] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    if (v && !filled) {
      setArtist(v.artist || '');
      setLinks(v.videoIds.map((id) => `https://youtu.be/${id}`).join('\n'));
      setFilled(true);
    }
  }, [v, filled]);
  const submit = async () => {
    setMsg(null);
    const list = links.split(/\s+/).map((x) => x.trim()).filter(Boolean);
    if (artist.trim().length > 80) { setMsg({ ok: false, text: 'Artist name must be 80 characters or fewer.' }); return; }
    if (list.length > 12) { setMsg({ ok: false, text: 'Use 12 links or fewer.' }); return; }
    setBusy(true);
    try {
      const saved = await saveMixVisuals(mixId, { artist: artist.trim(), links: list });
      qc.setQueryData(['mix-visuals', mixId], saved);
      qc.invalidateQueries({ queryKey: ['mix-visuals', mixId] });
      setMsg({ ok: true, text: saved.videoIds.length ? `Saved. ${saved.videoIds.length} clip${saved.videoIds.length === 1 ? '' : 's'} will play.` : 'Saved. Clips are picked from the artist name.' });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message === 'Unauthorized' ? 'Your session expired. Please sign in again.' : (e?.message || 'Could not save. Please try again.') });
    } finally {
      setBusy(false);
    }
  };
  return (
    <View testID="footage-section">
      <Text style={styles.label}>Concert footage</Text>
      <Text style={styles.help}>Muted concert clips play behind your mix. Paste links, or just set the artist.</Text>
      <TextInput style={[styles.input, { marginTop: 12 }]} value={artist} onChangeText={setArtist} placeholder="Artist" placeholderTextColor={C.placeholder}
        maxLength={80} autoCapitalize="words" accessibilityLabel="Artist name" testID="footage-artist" />
      <TextInput style={[styles.input, { marginTop: 8, minHeight: 96, paddingTop: 12, textAlignVertical: 'top' }]} value={links} onChangeText={setLinks}
        placeholder="YouTube links (one per line)" placeholderTextColor={C.placeholder} multiline autoCapitalize="none" autoCorrect={false}
        keyboardType="url" accessibilityLabel="YouTube links, one per line" testID="footage-links" />
      {msg ? <Text style={[styles.footMsg, { color: msg.ok ? C.success : C.error }]} accessibilityLiveRegion="polite">{msg.text}</Text> : null}
      <TouchableOpacity style={[styles.footBtn, busy && { opacity: 0.6 }]} onPress={submit} disabled={busy} accessibilityRole="button" accessibilityLabel="Save concert footage" testID="footage-save">
        {busy ? <ActivityIndicator color={C.primaryLight} /> : <Text style={styles.actionText}>Save footage</Text>}
      </TouchableOpacity>
    </View>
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

/** Owner playback inside the sheet: the whole mix, not the 50s preview (player fetches /full for the owner). */
function OwnerListen({ mix, p }: { mix: FeedItem; p: ReturnType<typeof usePlayer> }) {
  const isCur = p.current?.id === mix.id;
  const loading = isCur && !p.playing && p.duration === 0 && p.position === 0;
  // Owner listens to the whole file once the player has swapped to /full; before that show the preview-length shape.
  const full = isCur ? !!p.current?.fullLength : true;
  const peaks = useMixPeaks(mix.id, { full, enabled: mix.mediaType === 'audio' });
  const tap = () => (isCur ? p.toggle() : p.load(mix));
  const jump = (d: number) => { if (isCur) p.seek(Math.min(Math.max(0, p.position + d), p.duration || p.position + d)); };
  return (
    <View style={styles.listenCard} testID="owner-listen">
    <View style={styles.listen}>
      <TouchableOpacity onPress={tap} style={styles.listenPlay} accessibilityRole="button"
        accessibilityLabel={isCur && p.playing ? 'Pause your mix' : 'Play your full mix'} testID="owner-play">
        <Ionicons name={isCur && p.playing ? 'pause' : 'play'} size={22} color="#fff" />
      </TouchableOpacity>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{isCur && p.playing ? 'Playing your full mix' : 'Listen to your full mix'}</Text>
        <Text style={styles.help}>
          {isCur && p.duration > 0 ? `${fmtTime(p.position)} / ${fmtTime(p.duration)}` : loading ? 'Loading...' : 'Fans hear a 50-second preview until they buy.'}
        </Text>
      </View>
      <TouchableOpacity onPress={() => jump(-15)} disabled={!isCur} hitSlop={8} accessibilityLabel="Back 15 seconds" style={{ opacity: isCur ? 1 : 0.35 }}>
        <Ionicons name="play-back" size={20} color={C.primaryLight} />
      </TouchableOpacity>
      <TouchableOpacity onPress={() => jump(30)} disabled={!isCur} hitSlop={8} accessibilityLabel="Forward 30 seconds" style={{ opacity: isCur ? 1 : 0.35 }}>
        <Ionicons name="play-forward" size={20} color={C.primaryLight} />
      </TouchableOpacity>
      {peaks && isCur ? <LiveMeter level={peakAt(peaks, p.position, p.duration)} active={p.playing} /> : null}
    </View>
    <ConcertFootage mixId={mix.id} playing={isCur && p.playing} height={200} />
    {peaks ? (
      <MixWaveform data={peaks} position={isCur ? p.position : 0} duration={isCur ? p.duration : peaks.duration}
        onSeek={(s) => { if (isCur) p.seek(s); }} interactive={isCur} height={48} testID="owner-wave" />
    ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  listenCard: { padding: 14, gap: 10, borderRadius: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, marginBottom: 16 },
  listen: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  listenPlay: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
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
  footMsg: { fontSize: 14, marginTop: 8 },
  footBtn: { marginTop: 12, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  err: { color: C.error, fontSize: 14, marginTop: 16 },
  save: { marginTop: 24, backgroundColor: C.primary, borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
