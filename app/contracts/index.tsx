import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../constants/colors';
import { useContracts, useBookings, type Contract } from '../../lib/api';
import { contractChip, bookingTotal, money, shortDate } from '../../lib/contracts';

export default function ContractsScreen() {
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    AsyncStorage.getItem('auth_user').then(raw => {
      try { setUserId(raw ? JSON.parse(raw).id : null); } catch { setUserId(null); }
    });
  }, []);

  const contracts = useContracts();
  const bookings = useBookings();
  const byId = new Map((bookings.data ?? []).map(b => [b.id, b]));

  // Sign-now contracts first, then newest.
  const rank = (c: Contract) => (contractChip(c, userId).label === 'Needs your signature' ? 0 : 1);
  const rows = [...(contracts.data ?? [])].sort((a, b) => rank(a) - rank(b));

  const refresh = () => { contracts.refetch(); bookings.refetch(); };

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'My Contracts' }} />
      {contracts.isLoading ? (
        <View style={s.center}><ActivityIndicator color={Colors.primary} size="large" /></View>
      ) : contracts.isError ? (
        <View style={s.center}>
          <Ionicons name="cloud-offline-outline" size={40} color={Colors.textMuted} />
          <Text style={s.msg}>Could not load contracts.</Text>
          <TouchableOpacity style={s.btn} onPress={refresh}><Text style={s.btnText}>Retry</Text></TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={c => c.id}
          contentContainerStyle={rows.length ? s.list : s.emptyWrap}
          refreshControl={<RefreshControl refreshing={contracts.isRefetching} onRefresh={refresh} tintColor={Colors.primary} />}
          ListEmptyComponent={
            <View style={s.center}>
              <Ionicons name="document-text-outline" size={40} color={Colors.textMuted} />
              <Text style={s.msg}>No contracts yet. One is made automatically when a booking is confirmed.</Text>
              <TouchableOpacity style={s.btn} onPress={() => router.push('/(tabs)/bookings' as any)}>
                <Text style={s.btnText}>View bookings</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => {
            const b = byId.get(item.bookingId);
            const chip = contractChip(item, userId);
            const other = userId === item.djId ? b?.venue?.name : b?.djProfile?.stageName;
            const total = bookingTotal(b, item);
            const meta = [shortDate(b?.eventDate), money(total)].filter(Boolean).join('  ·  ');
            return (
              <TouchableOpacity style={s.card} activeOpacity={0.8} onPress={() => router.push(`/contracts/${item.id}` as any)}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.title} numberOfLines={1}>{b?.eventName || other || 'Contract'}</Text>
                  {!!b?.eventName && !!other && <Text style={s.sub} numberOfLines={1}>{other}</Text>}
                  {!!meta && <Text style={s.sub}>{meta}</Text>}
                  <View style={[s.chip, { backgroundColor: chip.bg }]}>
                    <Text style={[s.chipText, { color: chip.color }]}>{chip.label}</Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  emptyWrap: { flexGrow: 1 },
  msg: { color: Colors.textSecondary, fontSize: 16, textAlign: 'center', lineHeight: 22 },
  btn: { backgroundColor: Colors.primary, borderRadius: 12, paddingHorizontal: 24, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  list: { padding: 16, gap: 12 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.card, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, padding: 16 },
  title: { color: Colors.text, fontSize: 16, fontWeight: '700' },
  sub: { color: Colors.textSecondary, fontSize: 14 },
  chip: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4, marginTop: 4 },
  chipText: { fontSize: 12, fontWeight: '700' },
});
