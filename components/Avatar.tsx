import { View, Text, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { Colors } from '../constants/colors';
import { BASE_URL } from '../lib/api';

/** Round avatar: photo if there is one (relative /uploads URLs resolved), else violet initials. */
export function Avatar({ name, uri, size = 52 }: { name?: string; uri?: string | null; size?: number }) {
  const initials = (name || '??').split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2);
  const src = uri ? (uri.startsWith('/') ? `${BASE_URL}${uri}` : uri) : null;
  return (
    <View style={[s.wrap, { width: size, height: size, borderRadius: size / 2 }]}>
      {src ? (
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
      ) : (
        <Text style={[s.text, { fontSize: size * 0.35 }]}>{initials}</Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 },
  text: { color: '#fff', fontWeight: '800' },
});
