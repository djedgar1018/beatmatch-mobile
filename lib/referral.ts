// mm-share-referral-1212: referral capture, share logging and the "your shares brought N listeners" data.
// Flag: EXPO_PUBLIC_SHARE_GROWTH=0 turns all of it off (default on).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { BASE_URL, apiFetch } from './api';

export const SHARE_GROWTH = process.env.EXPO_PUBLIC_SHARE_GROWTH !== '0';
const K_REF = 'mm_ref_code';
const K_CLAIMED = 'mm_ref_claimed';
const K_DEVICE = 'mm_device_id';
const CODE_RE = /^[A-Z2-9]{6,10}$/;

export type ReferralStats = {
  code: string;
  link: string;
  clicks: number;
  installs: number;
  signups: number;
  listeners: number;
  streakWeeks: number;
  sharesThisWeek: number;
  postedThisWeek: boolean;
};

async function deviceId(): Promise<string> {
  let id = await AsyncStorage.getItem(K_DEVICE);
  if (!id) {
    id = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    await AsyncStorage.setItem(K_DEVICE, id);
  }
  return id;
}

/** Remember a ?ref= code from a deep link and tell the server once (install attribution). */
export async function captureRef(raw?: string | string[] | null, mixId?: string): Promise<void> {
  if (!SHARE_GROWTH) return;
  try {
    const code = String(Array.isArray(raw) ? raw[0] : raw || '').toUpperCase();
    if (!CODE_RE.test(code)) return;
    if (await AsyncStorage.getItem(K_CLAIMED)) return;
    await AsyncStorage.setItem(K_REF, code);
    await apiFetch('/api/referral/claim', {
      method: 'POST',
      authRequired: false,
      body: JSON.stringify({ code, deviceId: await deviceId(), mixId }),
    });
    await AsyncStorage.setItem(K_CLAIMED, '1');
  } catch { /* soft fail: retried on next deep link */ }
}

export async function getStoredRef(): Promise<string | undefined> {
  if (!SHARE_GROWTH) return undefined;
  try { return (await AsyncStorage.getItem(K_REF)) || undefined; } catch { return undefined; }
}

export async function fetchReferral(): Promise<ReferralStats | null> {
  if (!SHARE_GROWTH) return null;
  try { return await apiFetch<ReferralStats>('/api/me/referral'); } catch { return null; }
}

/** Link to share: the server landing page, tagged with my code when I have one. */
export function mixLink(mixId: string, code?: string | null): string {
  return `${BASE_URL}/m/${mixId}${code ? `?ref=${code}` : ''}`;
}

export function logShare(mixId: string, channel: 'link' | 'story' | 'copy'): void {
  if (!SHARE_GROWTH) return;
  apiFetch('/api/me/shares', { method: 'POST', body: JSON.stringify({ mixId, channel }) }).catch(() => {});
}

/** Download the 1080x1920 Story card to the cache and return its file URI. */
export async function downloadStoryCard(mixId: string): Promise<string> {
  const dir = new Directory(Paths.cache, 'share');
  if (!dir.exists) dir.create();
  const dest = new File(dir, `story-${mixId}.png`);
  if (dest.exists) dest.delete();
  const f = await File.downloadFileAsync(`${BASE_URL}/api/mixes/${mixId}/card.png?format=story`, dest);
  return f.uri;
}
