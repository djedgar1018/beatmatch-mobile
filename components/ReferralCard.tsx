// mm-share-referral-1212: "Your shares brought N listeners" + weekly posting streak + invite link.
import React, { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Colors as C } from '../constants/colors';
import { BASE_URL } from '../lib/api';
import { fetchReferral, SHARE_GROWTH, type ReferralStats } from '../lib/referral';

export default function ReferralCard() {
  const [r, setR] = useState<ReferralStats | null>(null);
  useEffect(() => { if (SHARE_GROWTH) fetchReferral().then(setR); }, []);
  if (!SHARE_GROWTH || !r) return null;

  const invite = `${BASE_URL}${r.link}`;
  const n = r.listeners;
  const nudge = r.postedThisWeek
    ? `Posted this week. Keep your ${r.streakWeeks}-week streak going next week.`
    : r.streakWeeks > 0 ? `Share a mix this week to keep your ${r.streakWeeks}-week streak.` : 'Share a mix this week to start a streak.';

  return (
    <View style={s.card}>
      <View style={s.row}>
        <View style={s.col}>
          <Text style={s.big}>{n}</Text>
          <Text style={s.cap}>{n === 1 ? 'listener from your shares' : 'listeners from your shares'}</Text>
        </View>
        <View style={s.col}>
          <View style={s.streakRow}>
            <Ionicons name="flame-outline" size={20} color={C.primaryLight} />
            <Text style={s.big}>{r.streakWeeks}</Text>
          </View>
          <Text style={s.cap}>week streak</Text>
        </View>
      </View>
      <Text style={s.nudge}>{n === 0 ? 'Nobody yet. Share a mix and your link will count the people who listen.' : nudge}</Text>
      <TouchableOpacity
        style={s.btn}
        onPress={() => Share.share({ message: `Join me on Mix-Match\n${invite}`, url: invite }).catch(() => {})}
        accessibilityRole="button" accessibilityLabel="Invite friends">
        <Ionicons name="person-add-outline" size={20} color="#fff" />
        <Text style={s.btnT}>Invite friends</Text>
      </TouchableOpacity>
      <TouchableOpacity style={s.link} onPress={() => router.push('/(tabs)/feed' as never)} accessibilityRole="button">
        <Text style={s.linkT}>Find a mix to share</Text>
        <Ionicons name="chevron-forward" size={16} color={C.primaryLight} />
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 16 },
  col: { flex: 1, gap: 4 },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  big: { color: C.textPrimary, fontSize: 32, fontWeight: '700' },
  cap: { color: C.textSecondary, fontSize: 14 },
  nudge: { color: C.textSecondary, fontSize: 14 },
  btn: { minHeight: 48, borderRadius: 12, backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnT: { color: '#fff', fontSize: 16, fontWeight: '700' },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  linkT: { color: C.primaryLight, fontSize: 14, fontWeight: '700' },
});
