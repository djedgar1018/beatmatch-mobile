import { ActionSheetIOS, Alert, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { BASE_URL } from './api';

// Profile picture flow: ask for photo (or camera) access, let the user crop a square, shrink to a 512px JPEG
// (a few dozen KB; the server caps uploads at 1.5 MB), PUT it to /api/me/avatar, return the new URL.
const SIZE = 512;

export type AvatarSource = 'library' | 'camera';

function sendToSettings(what: string) {
  Alert.alert(`${what} access is off`, `Allow ${what.toLowerCase()} access in Settings to set a profile photo.`, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) },
  ]);
}

async function authHeader(): Promise<Record<string, string>> {
  try {
    const t = await AsyncStorage.getItem('api_token');
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

/** Returns the new avatar URL, or null if the user cancelled or denied permission. Throws on upload failure. */
export async function chooseAvatar(source: AvatarSource): Promise<string | null> {
  const perm =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    sendToSettings(source === 'camera' ? 'Camera' : 'Photos');
    return null;
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 };
  const r = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];

  // Center-crop to a square if the picker did not, then shrink.
  const actions: ImageManipulator.Action[] = [];
  if (a.width && a.height && a.width !== a.height) {
    const side = Math.min(a.width, a.height);
    actions.push({ crop: { originX: Math.floor((a.width - side) / 2), originY: Math.floor((a.height - side) / 2), width: side, height: side } });
  }
  actions.push({ resize: { width: SIZE, height: SIZE } });
  const out = await ImageManipulator.manipulateAsync(a.uri, actions, { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG });

  // Native file upload: fetch(file://).blob() throws "Creating blobs from 'ArrayBuffer'... not supported" under expo/fetch.
  const res = await FileSystem.uploadAsync(`${BASE_URL}/api/me/avatar`, out.uri, {
    httpMethod: 'PUT',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { 'Content-Type': 'image/jpeg', ...(await authHeader()) },
  });
  let d: any = {};
  try { d = JSON.parse(res.body); } catch {}
  if (res.status < 200 || res.status >= 300) throw new Error(d?.message ?? 'Could not upload your photo. Try again.');
  if (!d?.avatarUrl) throw new Error('Upload finished but no photo URL came back. Try again.');
  return d.avatarUrl as string;
}

export async function removeAvatar(): Promise<void> {
  const res = await fetch(`${BASE_URL}/api/me/avatar`, { method: 'DELETE', headers: await authHeader() });
  if (!res.ok) throw new Error('Could not remove your photo. Try again.');
}

/** Action sheet: Choose photo / Take photo / Remove photo / Cancel. */
export function showAvatarMenu(hasPhoto: boolean, on: { choose: () => void; take: () => void; remove: () => void }) {
  const labels = ['Choose photo', 'Take photo', ...(hasPhoto ? ['Remove photo'] : []), 'Cancel'];
  const acts = [on.choose, on.take, ...(hasPhoto ? [on.remove] : []), () => {}];
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Profile photo', options: labels, cancelButtonIndex: labels.length - 1, destructiveButtonIndex: hasPhoto ? 2 : undefined },
      (i) => acts[i]?.(),
    );
  } else {
    Alert.alert('Profile photo', undefined, labels.map((text, i) => ({
      text,
      style: text === 'Cancel' ? 'cancel' : text === 'Remove photo' ? 'destructive' : 'default',
      onPress: acts[i],
    })) as any);
  }
}
