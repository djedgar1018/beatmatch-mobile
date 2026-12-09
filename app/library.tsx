import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Linking, Modal, TextInput, Switch,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Colors } from '../constants/colors';
import { apiFetch } from '../lib/api';
import { getStoredAuthUser } from '../lib/auth';
import { MAX_MIX_BYTES, oversizeMessage, uploadMixChunked } from '../lib/mixUpload';

const C = Colors;

interface MyMix {
  id: string;
  title: string;
  genre?: string;
  price?: number | string;
  isPublished?: boolean;
  isActive?: boolean;
}

type Picked = { uri: string; name: string; size: number };

export default function LibraryScreen() {
  const [isDJ, setIsDJ] = useState(false);
  const [mixes, setMixes] = useState<MyMix[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [open, setOpen] = useState(false);

  const [file, setFile] = useState<Picked | null>(null);
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [price, setPrice] = useState('');
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const user = await getStoredAuthUser<{ userType?: string }>();
      const dj = (user?.userType || '').toUpperCase() === 'DJ';
      setIsDJ(dj);
      if (dj) {
        const res = await apiFetch<any>('/api/mixes/my');
        setMixes(Array.isArray(res) ? res : Array.isArray(res?.mixes) ? res.mixes : []);
      }
    } catch (e: any) {
      setLoadError(e?.message === 'Unauthorized' ? 'Please sign in again to see your mixes.' : (e?.message || 'Could not load your mixes.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const pickFile = async () => {
    setFormError('');
    const res = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    let size = a.size ?? 0;
    if (!size) {
      const info: any = await FileSystem.getInfoAsync(a.uri);
      size = info?.size ?? 0;
    }
    if (size > MAX_MIX_BYTES) {
      setFile(null);
      setFormError(oversizeMessage(size));
      return;
    }
    setFile({ uri: a.uri, name: a.name, size });
    if (!title) setTitle(a.name.replace(/\.[^.]+$/, ''));
  };

  const resetForm = () => {
    setFile(null); setTitle(''); setGenre(''); setPrice(''); setRights(false);
    setProgress(0); setStatus(''); setFormError('');
  };

  const submit = async () => {
    setFormError('');
    const dollars = parseFloat(price);
    if (!file) return setFormError('Choose an audio file first.');
    if (!title.trim()) return setFormError('Add a title for your mix.');
    if (!genre.trim()) return setFormError('Add a genre.');
    if (!isFinite(dollars) || dollars < 0.99) return setFormError('Enter a price of at least $0.99, like 9.99.');
    if (!rights) return setFormError('You need to confirm you own the rights to this mix.');
    setBusy(true);
    try {
      setStatus('Uploading...');
      setProgress(0);
      const fileUrl = await uploadMixChunked(file.uri, file.size, setProgress);
      setStatus('Saving mix...');
      await apiFetch('/api/mixes', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), genre: genre.trim(), price: dollars, fileUrl, rightsConfirmed: true }),
      });
      setOpen(false);
      resetForm();
      await load();
      Alert.alert('Mix listed', 'Your mix is now in your library.');
    } catch (e: any) {
      setFormError(e?.message === 'Unauthorized' ? 'Your session expired. Please sign in again.' : (e?.message || 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  const renderEmpty = () => (
    <View style={styles.empty}>
      <View style={{ marginBottom: 16 }}>
        <Ionicons name="headset" size={64} color={C.primaryLight} />
      </View>
      {isDJ ? (
        <>
          <Text style={styles.emptyTitle}>No Mixes Yet</Text>
          <Text style={styles.emptyText}>Upload your first mix to start selling to fans and venues.</Text>
        </>
      ) : (
        <>
          <Text style={styles.emptyTitle}>No Downloads Yet</Text>
          <Text style={styles.emptyText}>Purchase mixes from DJ profiles to build your library.</Text>
          <TouchableOpacity style={styles.btn} onPress={() => Linking.openURL('https://beat-match-production.up.railway.app')}>
            <Text style={styles.btnText}>Browse DJs</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>My Mix Library</Text>
        {isDJ && (
          <TouchableOpacity style={styles.uploadBtn} onPress={() => { resetForm(); setOpen(true); }}>
            <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
            <Text style={styles.uploadBtnText}>Upload Mix</Text>
          </TouchableOpacity>
        )}
      </View>
      {loadError ? <Text style={styles.errorText}>{loadError}</Text> : null}
      {loading ? (
        <ActivityIndicator color={C.primary} size="large" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={isDJ ? mixes : []}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24 }}
          ListEmptyComponent={renderEmpty}
          renderItem={({ item }) => (
            <View style={styles.mixRow}>
              <View style={styles.mixIcon}><Ionicons name="musical-notes" size={20} color={C.primaryLight} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.mixTitle} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.mixMeta}>{item.genre || 'No genre'}</Text>
              </View>
              <Text style={styles.mixPrice}>${(Number(item.price ?? 0) / 100).toFixed(2)}</Text>
            </View>
          )}
        />
      )}

      <Modal visible={open} animationType="slide" onRequestClose={() => !busy && setOpen(false)}>
        <SafeAreaView style={styles.container}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.headerRow}>
              <Text style={styles.title}>Upload Mix</Text>
              <TouchableOpacity disabled={busy} onPress={() => setOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={26} color={C.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 0 }} keyboardShouldPersistTaps="handled">
              <TouchableOpacity style={styles.picker} onPress={pickFile} disabled={busy}>
                <Ionicons name={file ? 'musical-note' : 'folder-open-outline'} size={22} color={C.primaryLight} />
                <Text style={styles.pickerText} numberOfLines={1}>
                  {file ? `${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)` : 'Choose audio file'}
                </Text>
              </TouchableOpacity>
              <Text style={styles.label}>Title</Text>
              <TextInput style={styles.input} value={title} onChangeText={setTitle} editable={!busy} placeholder="Mix title" placeholderTextColor={C.placeholder} />
              <Text style={styles.label}>Genre</Text>
              <TextInput style={styles.input} value={genre} onChangeText={setGenre} editable={!busy} placeholder="House, Hip Hop, ..." placeholderTextColor={C.placeholder} />
              <Text style={styles.label}>Price (USD)</Text>
              <TextInput style={styles.input} value={price} onChangeText={setPrice} editable={!busy} keyboardType="decimal-pad" placeholder="9.99" placeholderTextColor={C.placeholder} />
              <View style={styles.rightsRow}>
                <Switch value={rights} onValueChange={setRights} disabled={busy} trackColor={{ true: C.primary, false: C.border }} />
                <Text style={styles.rightsText}>I own the rights to this mix</Text>
              </View>
              {busy ? (
                <View style={{ marginTop: 20 }}>
                  <View style={styles.barBg}><View style={[styles.barFill, { width: `${progress}%` }]} /></View>
                  <Text style={styles.statusText}>{status} {status === 'Uploading...' ? `${progress}%` : ''}</Text>
                </View>
              ) : null}
              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
              <TouchableOpacity style={[styles.btn, { marginTop: 20, alignItems: 'center' }, busy && { opacity: 0.6 }]} onPress={submit} disabled={busy}>
                <Text style={styles.btnText}>{busy ? 'Uploading...' : 'Upload Mix'}</Text>
              </TouchableOpacity>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 },
  title: { fontSize: 28, fontWeight: '700', color: C.textPrimary, padding: 20 },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  uploadBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: C.textPrimary, marginBottom: 8 },
  emptyText: { fontSize: 15, color: C.textSecondary, textAlign: 'center', marginBottom: 24 },
  btn: { backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 12 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  mixRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: 12, padding: 12, marginBottom: 10 },
  mixIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: C.primaryMuted, alignItems: 'center', justifyContent: 'center' },
  mixTitle: { color: C.textPrimary, fontSize: 16, fontWeight: '600' },
  mixMeta: { color: C.textSecondary, fontSize: 13, marginTop: 2 },
  mixPrice: { color: C.success, fontSize: 15, fontWeight: '700' },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.inputBg, borderWidth: 1, borderColor: C.inputBorder, borderStyle: 'dashed', borderRadius: 12, padding: 16 },
  pickerText: { color: C.textPrimary, fontSize: 15, flex: 1 },
  label: { color: C.textSecondary, fontSize: 13, fontWeight: '600', marginTop: 16, marginBottom: 6 },
  input: { backgroundColor: C.inputBg, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 10, color: C.textPrimary, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  rightsRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20 },
  rightsText: { color: C.textPrimary, fontSize: 15, flex: 1 },
  barBg: { height: 8, borderRadius: 4, backgroundColor: C.border, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: C.primary },
  statusText: { color: C.textSecondary, fontSize: 13, marginTop: 8 },
  errorText: { color: C.error, fontSize: 14, marginTop: 14, paddingHorizontal: 0 },
});
