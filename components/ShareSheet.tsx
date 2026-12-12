// mm-share-referral-1212: bottom sheet with "Share link" and "Share to Story".
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors as C } from '../constants/colors';
import { downloadStoryCard, fetchReferral, logShare, mixLink } from '../lib/referral';

type Props = { visible: boolean; onClose: () => void; mixId: string; title: string; djName?: string };

export default function ShareSheet({ visible, onClose, mixId, title, djName }: Props) {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!visible) return;
    setErr('');
    fetchReferral().then((r) => setCode(r?.code ?? null));
  }, [visible]);

  const link = mixLink(mixId, code);

  const shareLink = async () => {
    try {
      const r = await Share.share({ message: `${title}${djName ? ` by ${djName}` : ''} on Mix-Match\n${link}`, url: link });
      if (r.action === Share.sharedAction) logShare(mixId, 'link');
      onClose();
    } catch { setErr('Could not open the share sheet. Try again.'); }
  };

  const shareStory = async () => {
    setBusy(true); setErr('');
    try {
      const uri = await downloadStoryCard(mixId);
      const r = await Share.share({ url: uri });
      if (r.action === Share.sharedAction) logShare(mixId, 'story');
      onClose();
    } catch { setErr('Could not build the Story image. Check your connection and try again.'); }
    finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close share sheet" />
      <View style={s.sheet}>
        <View style={s.grab} />
        <Text style={s.h}>Share this mix</Text>
        <Text style={s.sub} numberOfLines={1}>{title}</Text>
        <TouchableOpacity style={s.primary} onPress={shareStory} disabled={busy} accessibilityRole="button" accessibilityLabel="Share to Story">
          {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="image-outline" size={20} color="#fff" />}
          <Text style={s.primaryT}>{busy ? 'Building your card' : 'Share to Story'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.secondary} onPress={shareLink} accessibilityRole="button" accessibilityLabel="Share link">
          <Ionicons name="link-outline" size={20} color={C.primaryLight} />
          <Text style={s.secondaryT}>Share link</Text>
        </TouchableOpacity>
        {err ? <Text style={s.err}>{err}</Text> : null}
        <TouchableOpacity style={s.cancel} onPress={onClose} accessibilityRole="button"><Text style={s.cancelT}>Cancel</Text></TouchableOpacity>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#000000AA' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32, gap: 12 },
  grab: { alignSelf: 'center', width: 48, height: 4, borderRadius: 2, backgroundColor: C.borderLight, marginBottom: 4 },
  h: { color: C.textPrimary, fontSize: 20, fontWeight: '700' },
  sub: { color: C.textSecondary, fontSize: 14, marginBottom: 4 },
  primary: { minHeight: 48, borderRadius: 12, backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryT: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: C.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryT: { color: C.primaryLight, fontSize: 16, fontWeight: '700' },
  err: { color: C.error, fontSize: 14 },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cancelT: { color: C.textSecondary, fontSize: 14, fontWeight: '700' },
});
