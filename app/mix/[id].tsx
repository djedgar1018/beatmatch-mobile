import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../constants/colors';
import { apiFetch } from '../../lib/api';
import { plainText } from '../../lib/text';
import { usePlayer, type FeedItem } from '../../lib/player';
import { ConcertFootage } from '../../components/ConcertFootage';

/** Deep link target: mix-match://mix/<id> and https://.../m/<id>. */
export default function MixDeepLink() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = usePlayer();
  const [item, setItem] = useState<FeedItem | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    apiFetch<FeedItem>(`/api/mixes/item/${id}`, { authRequired: false })
      .then((m) => { setItem(m); p.load(m); })
      .catch(() => setErr('This mix is not available. It may have been unpublished.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: item ? plainText(item.title) : 'Mix', headerBackTitle: 'Back', headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />
      {err ? (
        <>
          <Ionicons name="alert-circle-outline" size={48} color={Colors.textMuted} />
          <Text style={styles.t}>{err}</Text>
          <TouchableOpacity style={styles.cta} onPress={() => router.replace('/(tabs)/feed' as never)}><Text style={styles.ctaT}>Open the feed</Text></TouchableOpacity>
        </>
      ) : !item ? <ActivityIndicator color={Colors.primaryLight} size="large" /> : (
        <>
          {item.mediaType === 'audio'
            ? <View style={{ alignSelf: 'stretch' }}><ConcertFootage mixId={item.id} playing={p.playing && p.current?.id === item.id} height={200} /></View>
            : null}
          <Ionicons name="musical-notes" size={64} color={Colors.primaryLight} />
          <Text style={styles.h}>{plainText(item.title)}</Text>
          <Text style={styles.t}>{item.dj?.name}</Text>
          <TouchableOpacity style={styles.cta} onPress={() => (p.playing ? p.pause() : p.load(item))}>
            <Text style={styles.ctaT}>{p.playing && p.current?.id === item.id ? 'Pause' : 'Play'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.link} onPress={() => item.dj && router.push(`/dj/${item.dj.id}`)}>
            <Text style={styles.linkT}>View DJ profile</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  h: { color: Colors.textPrimary, fontSize: 24, fontWeight: '700', textAlign: 'center' },
  t: { color: Colors.textSecondary, fontSize: 16, textAlign: 'center' },
  cta: { minHeight: 48, paddingHorizontal: 32, borderRadius: 12, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  ctaT: { color: '#fff', fontSize: 16, fontWeight: '700' },
  link: { minHeight: 44, justifyContent: 'center' },
  linkT: { color: Colors.primaryLight, fontSize: 14, fontWeight: '600' },
});
