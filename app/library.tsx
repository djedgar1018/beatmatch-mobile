import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Linking, Modal, TextInput, Switch,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Alert, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { Image } from 'react-native';
import { Colors } from '../constants/colors';
import { apiFetch, BASE_URL } from '../lib/api';
import { getStoredAuthUser } from '../lib/auth';
import { getUploadConfig, oversizeMessage, uploadMix, uploadThumbnail, formatLimit, type UploadConfig, type MixKind } from '../lib/mixUpload';
import { plainText } from '../lib/text';
import { MixVideoPlayer, type VideoMix } from '../components/MixVideo';
import { MixManage } from '../components/MixManage';
import { StatusBadge, statusKind } from '../components/StatusBadge';
import type { FeedItem } from '../lib/player';

const C = Colors;

interface MyMix {
  id: string;
  title: string;
  genre?: string;
  price?: number | string;
  isPublished?: boolean;
  isActive?: boolean;
  mediaType?: 'audio' | 'video' | 'tiktok';
  thumbnailUrl?: string | null;
  videoStreamUrl?: string;
  embedUrl?: string | null;
  playCount?: number;
  likeCount?: number;
  repostCount?: number;
  pinned?: boolean;
  processingStatus?: string | null;
  tracklist?: { t: number; title: string }[];
}

type Picked = { uri: string; name: string; size: number; mime?: string; kind: MixKind };

export default function LibraryScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const tileW = Math.floor((width - 40 - 12) / 2);
  const [managing, setManaging] = useState<MyMix | null>(null);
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
  const [cfg, setCfg] = useState<UploadConfig>({ r2: false, maxBytes: 100 * 1024 * 1024 });
  const [playing, setPlaying] = useState<VideoMix | null>(null);
  const [tkOpen, setTkOpen] = useState(false);
  const [tkText, setTkText] = useState('');
  const [tkRights, setTkRights] = useState(false);
  const [tkBusy, setTkBusy] = useState(false);
  const [tkMsg, setTkMsg] = useState('');
  const [tkApi, setTkApi] = useState<{ enabled: boolean; linked: boolean } | null>(null);
  const [tkList, setTkList] = useState<{ id: string; title: string; cover?: string; shareUrl: string }[] | null>(null);
  const [tkPick, setTkPick] = useState<Record<string, boolean>>({});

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
    const res = await DocumentPicker.getDocumentAsync({
      type: ['audio/*', 'video/mp4', 'video/quicktime', 'video/x-m4v'], copyToCacheDirectory: true, multiple: false,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    let size = a.size ?? 0;
    if (!size) {
      const info: any = await FileSystem.getInfoAsync(a.uri);
      size = info?.size ?? 0;
    }
    const kind: MixKind = (a.mimeType || '').startsWith('video/') || /\.(mp4|mov|m4v)$/i.test(a.name) ? 'video' : 'audio';
    // Only block when we know the size is over the limit. Unknown size goes through and the server decides.
    if (size > cfg.maxBytes) {
      setFile(null);
      setFormError(oversizeMessage(size, cfg, kind));
      return;
    }
    setFile({ uri: a.uri, name: a.name, size, mime: a.mimeType, kind });
    if (!title) setTitle(plainText(a.name.replace(/\.[^.]+$/, '')));
  };

  const openUpload = () => {
    resetForm();
    setOpen(true);
    getUploadConfig().then(setCfg);
  };

  const resetForm = () => {
    setFile(null); setTitle(''); setGenre(''); setPrice(''); setRights(false);
    setProgress(0); setStatus(''); setFormError('');
  };

  const submit = async () => {
    setFormError('');
    if (!file) return setFormError('Choose an audio or video file first.');
    const isVideo = file.kind === 'video';
    const dollars = price.trim() === '' ? 0 : parseFloat(price);
    if (!title.trim()) return setFormError('Add a title for your mix.');
    if (!isVideo && !genre.trim()) return setFormError('Add a genre.');
    if (!isVideo && (!isFinite(dollars) || dollars < 0.99)) return setFormError('Enter a price of at least $0.99, like 9.99.');
    if (isVideo && (!isFinite(dollars) || (dollars !== 0 && dollars < 0.99))) return setFormError('Leave the price blank for a free showcase video, or enter $0.99 or more.');
    if (!rights) return setFormError('You need to confirm you own the rights to this mix.');
    setBusy(true);
    try {
      setStatus('Uploading...');
      setProgress(0);
      const size = file.size || (await FileSystem.getInfoAsync(file.uri) as any)?.size || 0;
      const fileUrl = await uploadMix(file.uri, size, file.name, file.mime, file.kind, cfg, setProgress);
      let thumbnailUrl: string | null = null;
      if (isVideo) {
        setStatus('Creating thumbnail...');
        try {
          const t = await VideoThumbnails.getThumbnailAsync(file.uri, { time: 1000, quality: 0.7 });
          thumbnailUrl = await uploadThumbnail(t.uri);
        } catch (_) { /* the mix still saves without a poster */ }
      }
      setStatus('Saving mix...');
      await apiFetch('/api/mixes', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(), genre: genre.trim() || undefined, price: dollars, fileUrl,
          mediaType: file.kind, ...(thumbnailUrl ? { thumbnailUrl } : {}), rightsConfirmed: true,
        }),
      });
      setOpen(false);
      resetForm();
      await load();
      Alert.alert(isVideo ? 'Video added' : 'Mix listed', isVideo ? 'Your video is on your profile.' : 'Your mix is now in your library.');
    } catch (e: any) {
      setFormError(e?.message === 'Unauthorized' ? 'Your session expired. Please sign in again.' : (e?.message || 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  const loadTkStatus = useCallback(() => {
    apiFetch<{ enabled: boolean; linked: boolean }>('/api/tiktok/status').then(setTkApi).catch(() => setTkApi({ enabled: false, linked: false }));
  }, []);

  const connectTikTok = async () => {
    setTkMsg('');
    try {
      const r = await apiFetch<{ url: string }>('/api/tiktok/auth-url', { method: 'POST' });
      await Linking.openURL(r.url);
    } catch (e: any) { setTkMsg(e?.message || 'Could not start TikTok connect.'); }
  };

  const listMyTikToks = async () => {
    setTkMsg(''); setTkBusy(true);
    try {
      const r = await apiFetch<{ videos: { id: string; title: string; cover?: string; shareUrl: string }[] }>('/api/tiktok/videos', { method: 'POST', body: JSON.stringify({}) });
      setTkList(r.videos);
      setTkPick({});
    } catch (e: any) { setTkMsg(e?.message || 'Could not load your TikToks.'); }
    finally { setTkBusy(false); }
  };

  const importPicked = () => {
    const urls = (tkList || []).filter((v) => tkPick[v.id]).map((v) => v.shareUrl);
    if (!urls.length) return setTkMsg('Tap the videos you want to add.');
    setTkText(urls.join('\n'));
    setTkRights(true);
    setTkList(null);
    setTkMsg('Selected. Confirm below and tap Import videos.');
  };

  const importTikTok = async () => {
    setTkMsg('');
    const urls = tkText.split(/\s+/).map((u) => u.trim()).filter(Boolean);
    if (urls.length === 0) return setTkMsg('Paste at least one TikTok video link.');
    if (!tkRights) return setTkMsg('Confirm these TikToks are yours.');
    setTkBusy(true);
    try {
      const res = await apiFetch<{ results: { url: string; status: string; message?: string }[]; added: number }>(
        '/api/mixes/tiktok/import', { method: 'POST', body: JSON.stringify({ urls, rightsConfirmed: true }) });
      const bad = res.results.filter((r) => r.status === 'error');
      const dup = res.results.filter((r) => r.status === 'duplicate').length;
      await load();
      if (bad.length === 0) {
        setTkOpen(false); setTkText(''); setTkRights(false);
        Alert.alert('TikTok imported', `${res.added} added${dup ? `, ${dup} already in your library` : ''}.`);
      } else {
        setTkText(bad.map((b) => b.url).join('\n'));
        setTkMsg(`${res.added} added. ${bad.length} could not be imported: ${bad[0].message || 'unknown error'}`);
      }
    } catch (e: any) {
      setTkMsg(e?.message === 'Unauthorized' ? 'Your session expired. Please sign in again.' : (e?.message || 'Import failed. Please try again.'));
    } finally {
      setTkBusy(false);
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
          <Text style={styles.emptyText}>Upload your first mix or import a TikTok to start building your profile.</Text>
          <TouchableOpacity style={styles.btn} onPress={openUpload}>
            <Text style={styles.btnText}>Upload a mix</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <Text style={styles.emptyTitle}>No Downloads Yet</Text>
          <Text style={styles.emptyText}>Purchase mixes from DJ profiles to build your library.</Text>
          <TouchableOpacity style={styles.btn} onPress={() => router.push('/(tabs)/discover' as never)}>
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
      </View>
      {isDJ && (
        <View style={styles.actionRow}>
          <TouchableOpacity style={[styles.uploadBtn, { flex: 1 }]} onPress={openUpload}>
            <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
            <Text style={styles.uploadBtnText}>Upload Mix</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.outlineBtn, { flex: 1 }]} onPress={() => { setTkMsg(''); setTkList(null); setTkOpen(true); loadTkStatus(); }}>
            <Ionicons name="logo-tiktok" size={18} color={C.primaryLight} />
            <Text style={styles.outlineBtnText}>Import TikTok</Text>
          </TouchableOpacity>
        </View>
      )}
      {loadError ? <Text style={styles.errorText}>{loadError}</Text> : null}
      {loading ? (
        <ActivityIndicator color={C.primary} size="large" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={isDJ ? [...mixes].sort((x, y) => Number(!!y.pinned) - Number(!!x.pinned)) : []}
          keyExtractor={(m) => String(m.id)}
          numColumns={2}
          columnWrapperStyle={{ gap: 12 }}
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24 }}
          ListHeaderComponent={isDJ && mixes.length > 0 ? (
            <View style={styles.statsRow}>
              {[
                { icon: 'albums' as const, n: mixes.length, l: 'Mixes' },
                { icon: 'play' as const, n: mixes.reduce((a, m) => a + (m.playCount || 0), 0), l: 'Plays' },
                { icon: 'heart' as const, n: mixes.reduce((a, m) => a + (m.likeCount || 0), 0), l: 'Likes' },
              ].map((x) => (
                <View key={x.l} style={styles.stat}>
                  <Ionicons name={x.icon} size={16} color={C.primaryLight} />
                  <Text style={styles.statN}>{x.n.toLocaleString()}</Text>
                  <Text style={styles.statL}>{x.l}</Text>
                </View>
              ))}
            </View>
          ) : null}
          ListEmptyComponent={renderEmpty}
          renderItem={({ item }) => {
            const isMedia = item.mediaType === 'video' || item.mediaType === 'tiktok';
            const thumb = item.thumbnailUrl ? (item.thumbnailUrl.startsWith('http') ? item.thumbnailUrl : `${BASE_URL}${item.thumbnailUrl}`) : null;
            return (
              <TouchableOpacity style={[styles.tile, { width: tileW }]} activeOpacity={0.85} onPress={() => setManaging(item)}
                accessibilityLabel={`Manage ${plainText(item.title)}`}>
                <View style={[styles.art, { width: tileW, height: tileW }]}>
                  {thumb ? <Image source={{ uri: thumb }} style={{ width: tileW, height: tileW }} /> : (
                    <Ionicons name={item.mediaType === 'tiktok' ? 'logo-tiktok' : isMedia ? 'videocam' : 'musical-notes'} size={40} color={C.primaryLight} />
                  )}
                  <View style={styles.badgeTL}>
                    {item.pinned ? <StatusBadge kind="pinned" compact /> : null}
                    {statusKind(item.processingStatus) !== 'ready' ? <StatusBadge kind={statusKind(item.processingStatus)} /> : null}
                  </View>
                  <View style={styles.typeChip}>
                    <Ionicons name={item.mediaType === 'tiktok' ? 'logo-tiktok' : isMedia ? 'videocam' : 'musical-notes'} size={12} color="#fff" />
                  </View>
                </View>
                <View style={{ padding: 12 }}>
                  <Text style={styles.mixTitle} numberOfLines={1}>{plainText(item.title)}</Text>
                  <Text style={styles.mixMeta} numberOfLines={1}>
                    {item.genre ? plainText(item.genre) : item.mediaType === 'tiktok' ? 'TikTok' : item.mediaType === 'video' ? 'Video' : 'Mix'}
                  </Text>
                  <View style={styles.tileFoot}>
                    <Ionicons name="play" size={12} color={C.textSecondary} />
                    <Text style={styles.mixMeta}>{(item.playCount || 0).toLocaleString()}</Text>
                    {!isMedia ? <Text style={styles.mixPrice}>${(Number(item.price ?? 0) / 100).toFixed(2)}</Text> : null}
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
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
                <Ionicons name={file ? (file.kind === 'video' ? 'videocam' : 'musical-note') : 'folder-open-outline'} size={22} color={C.primaryLight} />
                <Text style={styles.pickerText} numberOfLines={1}>
                  {file ? `${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)` : `Choose audio or video (up to ${formatLimit(cfg.maxBytes)})`}
                </Text>
              </TouchableOpacity>
              <Text style={styles.helpText}>
                {cfg.r2
                  ? 'Long sets are fine. Big files upload in pieces, so a dropped connection will not restart the whole thing.'
                  : `Uploads are limited to ${formatLimit(cfg.maxBytes)} right now. For a longer set, export a smaller file.`}
              </Text>
              <Text style={styles.label}>Title</Text>
              <TextInput style={styles.input} value={title} onChangeText={setTitle} editable={!busy} placeholder="Mix title" placeholderTextColor={C.placeholder} />
              <Text style={styles.label}>{file?.kind === 'video' ? 'Genre (optional)' : 'Genre'}</Text>
              <TextInput style={styles.input} value={genre} onChangeText={setGenre} editable={!busy} placeholder="House, Hip Hop, ..." placeholderTextColor={C.placeholder} />
              <Text style={styles.label}>{file?.kind === 'video' ? 'Price (USD, leave blank for free)' : 'Price (USD)'}</Text>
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

      <Modal visible={tkOpen} animationType="slide" onRequestClose={() => !tkBusy && setTkOpen(false)}>
        <SafeAreaView style={styles.container}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.headerRow}>
              <Text style={styles.title}>Import TikTok</Text>
              <TouchableOpacity disabled={tkBusy} onPress={() => setTkOpen(false)} hitSlop={10} accessibilityLabel="Close">
                <Ionicons name="close" size={26} color={C.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 0 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.helpText}>
                Open a video in TikTok, tap Share, Copy link, then paste it here. Add one link per line, up to 20.
                Videos play through TikTok and are not copied into Mix-Match.
              </Text>
              {tkApi?.enabled ? (
                <View style={{ marginTop: 16 }}>
                  {tkApi.linked ? (
                    <TouchableOpacity style={styles.outlineBtn} onPress={listMyTikToks} disabled={tkBusy}>
                      <Ionicons name="list" size={18} color={C.primaryLight} />
                      <Text style={styles.outlineBtnText}>Choose from my TikToks</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity style={styles.outlineBtn} onPress={connectTikTok}>
                      <Ionicons name="link" size={18} color={C.primaryLight} />
                      <Text style={styles.outlineBtnText}>Connect TikTok account</Text>
                    </TouchableOpacity>
                  )}
                  {tkList ? (tkList.length === 0 ? <Text style={[styles.helpText, { marginTop: 12 }]}>No public videos found on that account. Paste links below instead.</Text> : (
                    <View style={{ marginTop: 12 }}>
                      {tkList.map((v) => (
                        <TouchableOpacity key={v.id} style={styles.tkRow} onPress={() => setTkPick({ ...tkPick, [v.id]: !tkPick[v.id] })}>
                          {v.cover ? <Image source={{ uri: v.cover }} style={styles.tkCover} /> : <View style={styles.tkCover} />}
                          <Text style={[styles.mixTitle, { flex: 1 }]} numberOfLines={2}>{plainText(v.title) || 'Untitled TikTok'}</Text>
                          <Ionicons name={tkPick[v.id] ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={tkPick[v.id] ? C.primaryLight : C.textMuted} />
                        </TouchableOpacity>
                      ))}
                      <TouchableOpacity style={[styles.btn, { alignItems: 'center', marginTop: 8 }]} onPress={importPicked}>
                        <Text style={styles.btnText}>Use selected</Text>
                      </TouchableOpacity>
                    </View>
                  )) : null}
                </View>
              ) : null}
              <TextInput
                style={[styles.input, { minHeight: 140, textAlignVertical: 'top', marginTop: 16 }]}
                value={tkText} onChangeText={setTkText} editable={!tkBusy} multiline autoCapitalize="none" autoCorrect={false}
                placeholder="https://www.tiktok.com/@you/video/..." placeholderTextColor={C.placeholder}
              />
              <View style={styles.rightsRow}>
                <Switch value={tkRights} onValueChange={setTkRights} disabled={tkBusy} trackColor={{ true: C.primary, false: C.border }} />
                <Text style={styles.rightsText}>These TikToks are mine</Text>
              </View>
              {tkMsg ? <Text style={styles.errorText}>{tkMsg}</Text> : null}
              <TouchableOpacity style={[styles.btn, { marginTop: 20, alignItems: 'center' }, tkBusy && { opacity: 0.6 }]} onPress={importTikTok} disabled={tkBusy}>
                {tkBusy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Import videos</Text>}
              </TouchableOpacity>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      <MixManage
        mix={managing as unknown as FeedItem | null}
        pinnedCount={mixes.filter((m) => m.pinned).length}
        onClose={() => setManaging(null)}
        onSaved={load}
        onWatch={(m) => { setManaging(null); setTimeout(() => setPlaying(m as unknown as VideoMix), 350); }}
      />
      <MixVideoPlayer mix={playing} onClose={() => setPlaying(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 },
  title: { fontSize: 24, fontWeight: '700', color: C.textPrimary, padding: 20 },
  actionRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginBottom: 16 },
  outlineBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: C.primaryLight, borderRadius: 10, paddingHorizontal: 12, minHeight: 44 },
  outlineBtnText: { color: C.primaryLight, fontWeight: '600', fontSize: 14 },
  helpText: { color: C.textSecondary, fontSize: 14, lineHeight: 20 },
  mixThumb: { width: 40, height: 40, borderRadius: 10 },
  mixPlay: { position: 'absolute', right: 2, bottom: 2, width: 16, height: 16, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 12, minHeight: 44 },
  uploadBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: C.textPrimary, marginBottom: 8 },
  emptyText: { fontSize: 16, color: C.textSecondary, textAlign: 'center', marginBottom: 24 },
  btn: { backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 12 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  mixRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: 12, padding: 12, marginBottom: 10 },
  mixIcon: { width: 40, height: 40, borderRadius: 10, overflow: 'hidden', backgroundColor: C.primaryMuted, alignItems: 'center', justifyContent: 'center' },
  mixTitle: { color: C.textPrimary, fontSize: 16, fontWeight: '600' },
  mixMeta: { color: C.textSecondary, fontSize: 12 },
  mixPrice: { color: C.success, fontSize: 14, fontWeight: '700', marginLeft: 'auto' },
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  stat: { flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: 12, paddingVertical: 12, alignItems: 'center', gap: 4 },
  statN: { color: C.textPrimary, fontSize: 20, fontWeight: '700' },
  statL: { color: C.textSecondary, fontSize: 12 },
  tkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8 },
  tkCover: { width: 44, height: 56, borderRadius: 8, backgroundColor: C.primaryMuted },
  tile: { backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: 12, overflow: 'hidden', marginBottom: 12 },
  art: { backgroundColor: C.primaryMuted, alignItems: 'center', justifyContent: 'center' },
  badgeTL: { position: 'absolute', top: 8, left: 8, gap: 4 },
  typeChip: { position: 'absolute', right: 8, bottom: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  tileFoot: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.inputBg, borderWidth: 1, borderColor: C.inputBorder, borderStyle: 'dashed', borderRadius: 12, padding: 16 },
  pickerText: { color: C.textPrimary, fontSize: 16, flex: 1 },
  label: { color: C.textSecondary, fontSize: 14, fontWeight: '600', marginTop: 16, marginBottom: 6 },
  input: { backgroundColor: C.inputBg, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 10, color: C.textPrimary, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  rightsRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20 },
  rightsText: { color: C.textPrimary, fontSize: 16, flex: 1 },
  barBg: { height: 8, borderRadius: 4, backgroundColor: C.border, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: C.primary },
  statusText: { color: C.textSecondary, fontSize: 14, marginTop: 8 },
  errorText: { color: C.error, fontSize: 14, marginTop: 14, paddingHorizontal: 0 },
});
