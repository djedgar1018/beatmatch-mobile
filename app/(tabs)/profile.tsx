import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { Colors } from '../../constants/colors';
import { useProfile, useUpdateProfile } from '../../lib/api';
import { signOutRevenueCatIdentity } from '../../lib/iap';
import { Avatar } from '../../components/Avatar';
import { chooseAvatar, removeAvatar, showAvatarMenu, type AvatarSource } from '../../lib/avatar';
import { Ionicons } from '@expo/vector-icons';

const BIO_MAX = 500;

/** Bio (DJ) or description (venue), editable in place. */
function BioEditor({ isDJ, value }: { isDJ: boolean; value?: string | null }) {
  const update = useUpdateProfile();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');
  const label = isDJ ? 'Bio' : 'About the venue';
  const placeholder = isDJ
    ? 'Your sound, residencies, the crowds you play for...'
    : 'Your room, capacity, the nights you run...';

  function start() { setDraft(value ?? ''); setEditing(true); }
  async function save() {
    const text = draft.trim();
    try {
      await update.mutateAsync((isDJ ? { bio: text } : { description: text }) as any);
      setEditing(false);
    } catch (e: any) {
      Alert.alert('Bio not saved', e?.message ?? 'Try again.');
    }
  }

  if (!editing) return (
    <View style={s.bioWrap}>
      <View style={s.bioHead}>
        <Text style={s.infoLabel}>{label}</Text>
        <TouchableOpacity onPress={start} hitSlop={12} accessibilityRole="button" accessibilityLabel={value ? `Edit ${label}` : `Add ${label}`} testID="bio-edit">
          <Text style={s.bioAction}>{value ? 'Edit' : 'Add'}</Text>
        </TouchableOpacity>
      </View>
      {value
        ? <Text style={s.bioText}>{value}</Text>
        : <TouchableOpacity onPress={start}><Text style={s.bioEmpty}>{isDJ ? 'Add a bio so venues know your sound.' : 'Add a description so DJs know your room.'}</Text></TouchableOpacity>}
    </View>
  );

  return (
    <View style={s.bioWrap}>
      <Text style={s.infoLabel}>{label}</Text>
      <TextInput
        style={s.bioInput}
        value={draft}
        onChangeText={(t) => setDraft(t.slice(0, BIO_MAX))}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        multiline
        autoFocus
        maxLength={BIO_MAX}
        textAlignVertical="top"
        testID="bio-input"
      />
      <View style={s.bioFoot}>
        <Text style={s.bioCount}>{draft.length}/{BIO_MAX}</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TouchableOpacity style={s.bioCancel} onPress={() => setEditing(false)} disabled={update.isPending} testID="bio-cancel">
            <Text style={s.bioCancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.bioSave, update.isPending && { opacity: 0.6 }]} onPress={save} disabled={update.isPending} testID="bio-save">
            {update.isPending ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.bioSaveText}>Save</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value?: string | number }) {
  if (!value) return null;
  return (
    <View style={s.infoRow}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={s.infoValue}>{String(value)}</Text>
    </View>
  );
}

export default function ProfileScreen() {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<any>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const { data: profile, isLoading, isError, refetch } = useProfile(!!user);

  useEffect(() => {
    AsyncStorage.getItem('auth_user').then(raw => {
      setUser(raw ? JSON.parse(raw) : null);
      setAuthChecked(true);
    });
  }, []);

  const [uploading, setUploading] = useState(false);

  async function applyAvatar(run: () => Promise<string | null | void>) {
    setUploading(true);
    try {
      await run();
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['djs'] });
      queryClient.invalidateQueries({ queryKey: ['dj'] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    } catch (e: any) {
      Alert.alert('Photo not saved', e?.message ?? 'Try again.');
    } finally {
      setUploading(false);
    }
  }

  function editPhoto(hasPhoto: boolean) {
    const pick = (src: AvatarSource) => () => applyAvatar(() => chooseAvatar(src));
    showAvatarMenu(hasPhoto, {
      choose: pick('library'),
      take: pick('camera'),
      remove: () => applyAvatar(removeAvatar),
    });
  }

  async function handleLogout() {
    Alert.alert('Log Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out', style: 'destructive',
        onPress: async () => {
          await AsyncStorage.multiRemove(['auth_token', 'auth_user', 'api_token']);
          await signOutRevenueCatIdentity();
          queryClient.clear();
          router.replace('/auth');
        },
      },
    ]);
  }

  if (!authChecked) return (
    <SafeAreaView style={s.safe}>
      <View style={s.center}><ActivityIndicator color={Colors.primary} size="large" /></View>
    </SafeAreaView>
  );

  if (!user) return (
    <SafeAreaView style={s.safe}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <View style={{ marginBottom: 16 }}><Ionicons name="person-circle-outline" size={40} color={Colors.textMuted} /></View>
        <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700', marginBottom: 8 }}>Your Profile</Text>
        <Text style={{ color: '#8B9DB5', fontSize: 15, textAlign: 'center', marginBottom: 32 }}>
          Create an account to build your DJ profile or manage your bookings.
        </Text>
        <TouchableOpacity onPress={() => router.push('/auth' as any)} style={{ backgroundColor: '#7C3AED', borderRadius: 12, paddingHorizontal: 32, paddingVertical: 14, marginBottom: 12, width: '100%', alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Sign Up Free</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.push('/auth' as any)} style={{ borderWidth: 1, borderColor: '#374151', borderRadius: 12, paddingHorizontal: 32, paddingVertical: 14, width: '100%', alignItems: 'center' }}>
          <Text style={{ color: '#9CA3AF', fontWeight: '600', fontSize: 16 }}>Sign In</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );

  if (isLoading) return (
    <SafeAreaView style={s.safe}>
      <View style={s.center}><ActivityIndicator color={Colors.primary} size="large" /></View>
    </SafeAreaView>
  );

  if (isError || !profile) return (
    <SafeAreaView style={s.safe}>
      <View style={s.center}>
        <Text style={s.errorText}>Failed to load profile</Text>
        <TouchableOpacity style={s.retryBtn} onPress={() => refetch()}>
          <Text style={s.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );

  const isDJ = profile.userType === 'DJ' || !!profile.stageName;
  const displayName = isDJ ? (profile.stageName ?? `${profile.user?.firstName} ${profile.user?.lastName}`) : `${profile.user?.firstName} ${profile.user?.lastName}`;
  const initials = (displayName || '??').split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        {/* Hero */}
        <View style={s.hero}>
          <TouchableOpacity activeOpacity={0.8} onPress={() => editPhoto(!!profile.profileImageUrl)} disabled={uploading} style={s.avatarBtn} accessibilityLabel="Change profile photo">
            <Avatar name={displayName} uri={profile.profileImageUrl} size={96} />
            {uploading ? (
              <View style={s.avatarBusy}><ActivityIndicator color="#fff" /></View>
            ) : (
              <View style={s.cameraBadge}><Ionicons name="camera" size={14} color={Colors.primaryLight} /></View>
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => editPhoto(!!profile.profileImageUrl)} disabled={uploading}>
            <Text style={s.changePhoto}>{profile.profileImageUrl ? 'Change photo' : 'Add profile photo'}</Text>
          </TouchableOpacity>
          <Text style={s.name}>{displayName}</Text>
          {profile.user?.email && <Text style={s.email}>{profile.user.email}</Text>}
          <View style={s.typeBadge}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Ionicons name={isDJ ? 'headset' : 'business'} size={14} color={Colors.primaryLight} /><Text style={s.typeText}>{isDJ ? 'DJ' : 'Venue'}</Text></View>
          </View>
        </View>

        {/* Info */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Profile Info</Text>
          <View style={s.card}>
            <InfoRow label="Stage Name" value={profile.stageName} />
            <InfoRow label="Location" value={profile.location} />
            <InfoRow label="Hourly Rate" value={profile.hourlyRate ? `$${profile.hourlyRate}/hr` : undefined} />
            <InfoRow label="Experience" value={profile.yearsExperience ? `${profile.yearsExperience} years` : undefined} />
            <BioEditor isDJ={isDJ} value={isDJ ? profile.bio : ((profile as any).description ?? profile.bio)} />
          </View>
        </View>

        {isDJ && profile.genres && profile.genres.length > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Genres</Text>
            <View style={s.genreWrap}>
              {profile.genres.map((g: string) => (
                <View key={g} style={s.genreBadge}>
                  <Text style={s.genreText}>{g}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={s.section}>
          <TouchableOpacity style={s.logoutBtn} onPress={handleLogout}>
            <Text style={s.logoutText}>Log Out</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  errorText: { color: Colors.textSecondary, fontSize: 16 },
  retryBtn: { backgroundColor: Colors.primary, paddingHorizontal: 24, paddingVertical: 10, borderRadius: 8 },
  retryText: { color: '#fff', fontWeight: '700' },
  hero: { alignItems: 'center', paddingTop: 32, paddingBottom: 24, borderBottomWidth: 1, borderBottomColor: Colors.border },
  avatarBtn: { marginBottom: 8 },
  avatarBusy: { position: 'absolute', top: 0, left: 0, width: 96, height: 96, borderRadius: 48, backgroundColor: '#000000AA', alignItems: 'center', justifyContent: 'center' },
  cameraBadge: { position: 'absolute', right: -2, bottom: -2, width: 30, height: 30, borderRadius: 15, backgroundColor: Colors.surfaceHigh, borderWidth: 2, borderColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  cameraBadgeText: { fontSize: 14 },
  changePhoto: { color: Colors.primaryLight, fontWeight: '700', fontSize: 14, marginBottom: 14 },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 34 },
  name: { fontSize: 22, fontWeight: '800', color: Colors.text, marginBottom: 4 },
  email: { fontSize: 14, color: Colors.textMuted, marginBottom: 10 },
  typeBadge: { backgroundColor: Colors.primaryMuted, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1, borderColor: Colors.primaryLight + '55' },
  typeText: { color: Colors.primaryLight, fontWeight: '700', fontSize: 13 },
  section: { padding: 20 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 12 },
  card: { backgroundColor: Colors.card, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  infoLabel: { fontSize: 14, color: Colors.textMuted, fontWeight: '500' },
  infoValue: { fontSize: 14, color: Colors.text, fontWeight: '600', flex: 1, textAlign: 'right', marginLeft: 16 },
  bioWrap: { padding: 16 },
  bioText: { fontSize: 14, color: Colors.textSecondary, lineHeight: 20, marginTop: 6 },
  bioHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bioAction: { color: Colors.primaryLight, fontWeight: '700', fontSize: 14 },
  bioEmpty: { fontSize: 14, color: Colors.textMuted, lineHeight: 20, marginTop: 6, fontStyle: 'italic' },
  bioInput: { minHeight: 110, marginTop: 8, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.primaryLight + '66', backgroundColor: Colors.background, color: Colors.text, fontSize: 15, lineHeight: 21 },
  bioFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  bioCount: { fontSize: 12, color: Colors.textMuted },
  bioCancel: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: Colors.border },
  bioCancelText: { color: Colors.textSecondary, fontWeight: '600', fontSize: 14 },
  bioSave: { minWidth: 76, alignItems: 'center', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.primary },
  bioSaveText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  genreWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  genreBadge: { borderWidth: 1, borderColor: Colors.primaryLight + '55', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: Colors.primaryMuted },
  genreText: { fontSize: 13, color: Colors.primaryLight, fontWeight: '500' },
  logoutBtn: { backgroundColor: Colors.card, borderRadius: 14, borderWidth: 1, borderColor: Colors.error + '44', padding: 16, alignItems: 'center' },
  logoutText: { color: Colors.error, fontWeight: '700', fontSize: 15 },
});
