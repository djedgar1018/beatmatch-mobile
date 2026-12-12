import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { plainText } from './text';
import { normalizeBookingsResponse, type BookingsResponse } from './bookings-contract';

export const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://beat-match-production.up.railway.app';

// ---------------------------------------------------------------------------
// Core fetch wrapper
// ---------------------------------------------------------------------------

type ApiFetchOptions = RequestInit & {
  /** Set false for public endpoints so a guest is not pushed to login. */
  authRequired?: boolean;
  /** Set false for public endpoints to avoid stale tokens breaking guest browsing. */
  includeAuthToken?: boolean;
};

const MARKUP = /<\/?[a-z][^>]*>|&(?:[a-z]+|#\d+|#x[0-9a-f]+);/i;

/** Server text can carry HTML tags or entities (&amp;, <b>). Decode every such string before it reaches a screen. */
function cleanDisplayText(v: any): any {
  if (typeof v === 'string') return !/^https?:\/\//i.test(v) && MARKUP.test(v) ? plainText(v) : v;
  if (Array.isArray(v)) return v.map(cleanDisplayText);
  if (v && typeof v === 'object') {
    const out: any = {};
    for (const k of Object.keys(v)) out[k] = cleanDisplayText(v[k]);
    return out;
  }
  return v;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const { authRequired = true, includeAuthToken = true, ...fetchOptions } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(fetchOptions.headers as Record<string, string>),
  };

  // Attach token from storage if available (React Native cookies unreliable)
  if (includeAuthToken) {
    try {
      const token = await AsyncStorage.getItem('api_token');
      if (token) headers['Authorization'] = `Bearer ${token}`;
    } catch (_) {}
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...fetchOptions,
    headers,
    credentials: includeAuthToken ? 'include' : 'omit',
  });

  if (res.status === 401) {
    if (authRequired) {
      await AsyncStorage.multiRemove(['auth_user', 'api_token']);
      // Avoid redirect loop — only redirect if not already on auth screen
      try { router.replace('/auth'); } catch (_) {}
    }
    throw new Error('Unauthorized');
  }

  if (!res.ok) {
    const body = await res.text();
    // Show the server's human message ("The event date is in the past...") instead of raw JSON.
    let message = body;
    try { const j = JSON.parse(body); if (j && typeof j.message === 'string') message = j.message; } catch (_) {}
    throw new Error(message || `HTTP ${res.status}`);
  }

  const text = await res.text();
  return text ? (cleanDisplayText(JSON.parse(text)) as T) : ({} as T);
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  userType: 'DJ' | 'VENUE' | 'ADMIN';
  createdAt: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  userType: 'DJ' | 'VENUE';
  referralCode?: string;
}

export interface AuthResponse {
  token?: string;
  user: AuthUser;
}

export async function login(payload: LoginPayload): Promise<AuthUser> {
  const raw = await apiFetch<Record<string, unknown>>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  // Server returns flat user OR {user: AuthUser} — normalize both
  const user = (raw.user as AuthUser) ?? (raw as unknown as AuthUser);
  // Normalize userType to uppercase
  if (user.userType) user.userType = (user.userType as string).toUpperCase() as 'DJ' | 'VENUE' | 'ADMIN';
  // Save token if provided
  const token = (raw.apiToken ?? raw.token) as string | undefined;
  if (token) await AsyncStorage.setItem('api_token', token);
  return user;
}

export async function register(payload: RegisterPayload): Promise<AuthUser> {
  const raw = await apiFetch<Record<string, unknown>>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const user = (raw.user as AuthUser) ?? (raw as unknown as AuthUser);
  if (user.userType) user.userType = (user.userType as string).toUpperCase() as 'DJ' | 'VENUE' | 'ADMIN';
  const token = (raw.apiToken ?? raw.token) as string | undefined;
  if (token) await AsyncStorage.setItem('api_token', token);
  return user;
}

export async function getMe(): Promise<AuthUser> {
  return apiFetch<AuthUser>('/api/auth/user');
}

// ---------------------------------------------------------------------------
// DJs
// ---------------------------------------------------------------------------

export interface DJ {
  id: string;
  userId: string;
  stageName: string;
  bio?: string;
  location?: string;
  hourlyRate?: number;
  rating?: number;
  genres?: string[];
  yearsExperience?: number;
  profileImageUrl?: string;
  user?: { firstName: string; lastName: string; email: string };
}

export interface DJsResponse {
  djs: DJ[];
  total: number;
  page: number;
  limit: number;
}

export function useDJs(params?: { search?: string; genre?: string; page?: number }) {
  const searchParams = new URLSearchParams();
  if (params?.search) searchParams.set('search', params.search);
  if (params?.genre) searchParams.set('genre', params.genre);
  if (params?.page) searchParams.set('page', String(params.page));

  const query = searchParams.toString();
  return useQuery<DJsResponse>({
    queryKey: ['djs', params],
    queryFn: () => apiFetch<DJsResponse>(`/api/djs/browse${query ? `?${query}` : ''}`, { authRequired: false, includeAuthToken: false }),
  });
}

export function useDJ(userId: string) {
  return useQuery<DJ>({
    queryKey: ['dj', userId],
    queryFn: async () =>
      normalizeDJ(await apiFetch<any>(`/api/profiles/dj/${userId}`, { authRequired: false, includeAuthToken: false })),
    enabled: !!userId,
  });
}

// 2026-10-23: the server returns { user, profile, mediaPosts } for this route, not a flat DJ, so the
// Book button got no userId ("No DJ selected", "$0/hr"). Accept both shapes.
function normalizeDJ(raw: any): DJ {
  if (!raw || raw.userId || !raw.profile) return raw as DJ;
  const p = raw.profile ?? {};
  const u = raw.user ?? {};
  return {
    id: p.id,
    userId: p.userId ?? u.id,
    stageName: p.stageName,
    bio: p.bio,
    location: p.location,
    hourlyRate: p.hourlyRate,
    rating: p.rating,
    genres: p.genres,
    yearsExperience: p.yearsExperience,
    profileImageUrl: p.profileImageUrl ?? u.profileImageUrl,
    user: u,
  } as DJ;
}

// ---------------------------------------------------------------------------
// Media posts (TikTok-style video portfolio)
// ---------------------------------------------------------------------------

export interface MediaPost {
  id: string;
  userId: string;
  mediaUrl: string;
  thumbnailUrl?: string | null;
  mediaType: 'video' | 'image';
  title?: string | null;
  description?: string | null;
  tags?: string[] | null;
  viewCount?: number;
  likeCount?: number;
  commentCount?: number;
  createdAt: string;
}

export function useUserMedia(userId: string) {
  return useQuery<MediaPost[]>({
    queryKey: ['media', 'user', userId],
    queryFn: async () => {
      const { posts } = await apiFetch<{ posts: MediaPost[] }>(
        `/api/media/user/${userId}`,
        { authRequired: false, includeAuthToken: false }
      );
      return posts;
    },
    enabled: !!userId,
  });
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

export interface Booking {
  id: string;
  eventName: string;
  eventDate: string;
  duration: number;
  description?: string;
  eventDescription?: string;
  proposedRate?: number;
  finalRate?: number;
  // Server stores lowercase ('pending'|'accepted'|'declined'|'counter_offered'|'completed'|'cancelled')
  // — widened to string so a case mismatch here can't silently break comparisons again.
  status: string;
  djId?: string;
  venueId?: string;
  isPaid?: boolean;
  balancePaid?: boolean;
  djProfile?: { stageName: string; profileImageUrl?: string };
  venue?: { name?: string };
  createdAt: string;
}

export interface BalanceStatus {
  totalAmount: number;
  depositPaid: number;
  balanceDue: number;
  balancePaid: boolean;
  bookingId: string;
  eventName: string;
}

export interface CreateBookingPayload {
  djUserId: string;
  eventName: string;
  eventDate: string;
  duration: number;
  description?: string;
  proposedRate?: number;
  startTime?: string;
}

export function useBookings(enabled = true) {
  return useQuery<Booking[]>({
    queryKey: ['bookings'],
    queryFn: async () => normalizeBookingsResponse(
      await apiFetch<BookingsResponse<Booking>>('/api/bookings')
    ),
    enabled,
    // A booking can be created/changed outside this mounted tab. Keep the list
    // fresh instead of retaining the first cached response for the app session.
    refetchInterval: 30000,
    refetchOnReconnect: true,
  });
}

export function useCreateBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateBookingPayload) =>
      apiFetch<Booking>('/api/bookings', {
        method: 'POST',
        // Server reads djId / eventDescription / startTime (NOT NULL); send both naming styles.
        body: JSON.stringify({
          ...payload,
          djId: payload.djUserId,
          eventDescription: payload.description,
          startTime: payload.startTime || 'TBD',
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export function useBooking(id: string | undefined) {
  return useQuery<Booking>({
    queryKey: ['booking', id],
    queryFn: () => apiFetch<Booking>(`/api/bookings/${id}`),
    enabled: !!id,
  });
}

export function useBalanceStatus(id: string | undefined, enabled = true) {
  return useQuery<BalanceStatus>({
    queryKey: ['booking', id, 'balance-status'],
    queryFn: () => apiFetch<BalanceStatus>(`/api/bookings/${id}/balance-status`),
    enabled: !!id && enabled,
  });
}

export function useSendBalanceInvoice(id: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<{ url: string; clientEmail: string }>(`/api/bookings/${id}/send-balance-invoice`, {
      method: 'POST',
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['booking', id] });
      queryClient.invalidateQueries({ queryKey: ['booking', id, 'balance-status'] });
    },
  });
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export interface Conversation {
  id: string;
  participantId: string;
  participantName: string;
  participantImageUrl?: string;
  lastMessage?: string;
  lastMessageAt?: string;
  unreadCount?: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  createdAt: string;
}

// Server returns { conversations: [{ partner: {id, firstName, profileImageUrl, djProfile?, venueProfile?}, lastMessage: Message }] }.
// Accept that or an already-flat array, and carry the partner's profile photo through.
function normalizeConversations(raw: any): Conversation[] {
  const list: any[] = Array.isArray(raw) ? raw : raw?.conversations ?? [];
  return list.map((c) => {
    if (!c.partner) return c as Conversation;
    const p = c.partner;
    const name = p.djProfile?.stageName ?? p.venueProfile?.venueName ?? [p.firstName, p.lastName].filter(Boolean).join(' ') ?? 'User';
    const last = c.lastMessage;
    return {
      id: p.id,
      participantId: p.id,
      participantName: name || 'User',
      participantImageUrl: p.profileImageUrl ?? undefined,
      lastMessage: typeof last === 'string' ? last : last?.content,
      lastMessageAt: typeof last === 'object' ? last?.createdAt : undefined,
    } as Conversation;
  });
}

export function useConversations(enabled = true) {
  return useQuery<Conversation[]>({
    queryKey: ['conversations'],
    queryFn: async () => normalizeConversations(await apiFetch<any>('/api/messages/conversations')),
    enabled,
    refetchInterval: 45000,
  });
}

export function useMessages(conversationId: string, enabled = true) {
  return useQuery<Message[]>({
    queryKey: ['messages', conversationId],
    queryFn: () => apiFetch<Message[]>(`/api/messages/${conversationId}`),
    refetchInterval: 45000,
    enabled: !!conversationId && enabled,
  });
}

export function useSendMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { conversationId: string; content: string }) =>
      apiFetch<Message>('/api/messages', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['messages', variables.conversationId] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export interface Profile {
  id: string;
  userId: string;
  stageName?: string;
  bio?: string;
  location?: string;
  hourlyRate?: number;
  genres?: string[];
  yearsExperience?: number;
  profileImageUrl?: string;
  userType?: 'DJ' | 'VENUE';
  user?: AuthUser;
}

export function useProfile(enabled = true) {
  return useQuery<Profile>({
    queryKey: ['profile'],
    queryFn: () => apiFetch<Profile>('/api/profiles/me'),
    enabled,
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<Profile>) =>
      apiFetch<Profile>('/api/profiles/me', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}

// ---------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------

export type ContractStatus = 'draft' | 'pending_dj' | 'pending_venue' | 'signed' | 'expired' | 'cancelled';

export interface Contract {
  id: string;
  bookingId: string;
  djId: string;
  venueId: string;
  riderDetails?: { hospitality?: string[]; equipment?: string[]; backstage?: string[]; transportation?: string; accommodation?: string } | null;
  technicalRequirements?: { soundSystem?: string; monitors?: string; djBooth?: string; lighting?: string; other?: string[] } | null;
  paymentTerms?: { totalAmount?: number; depositAmount?: number; depositDueDate?: string; finalPaymentDue?: string; paymentMethod?: string } | null;
  cancellationPolicy?: string | null;
  additionalTerms?: string | null;
  djSignature?: string | null;
  djSignedAt?: string | null;
  venueSignature?: string | null;
  venueSignedAt?: string | null;
  status: ContractStatus;
  createdAt?: string;
}

export function useContracts(enabled = true) {
  return useQuery<Contract[]>({
    queryKey: ['contracts'],
    queryFn: async () => (await apiFetch<{ contracts?: Contract[] }>('/api/contracts')).contracts ?? [],
    enabled,
  });
}

export function useContract(id: string | undefined) {
  return useQuery<{ contract: Contract; booking: Booking | null }>({
    queryKey: ['contract', id],
    queryFn: () => apiFetch<{ contract: Contract; booking: Booking | null }>(`/api/contracts/${id}`),
    enabled: !!id,
  });
}

export function useSignContract(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (signature: string) =>
      apiFetch<Contract>(`/api/contracts/${id}/sign`, {
        method: 'PATCH',
        body: JSON.stringify({ signature }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contract', id] });
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
    },
  });
}

/** Downloads the contract PDF (bearer auth) to the cache dir and returns its file URI. */
export async function downloadContractPdf(id: string): Promise<string> {
  const FileSystem = await import('expo-file-system/legacy');
  const token = await AsyncStorage.getItem('api_token');
  const dest = `${FileSystem.cacheDirectory}mixmatch-contract-${id.slice(0, 8)}.pdf`;
  const res = await FileSystem.downloadAsync(`${BASE_URL}/api/contracts/${id}/pdf`, dest, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 403) throw new Error('PDF download is part of a paid plan.');
  if (res.status !== 200) throw new Error('Could not download the PDF. Try again.');
  return res.uri;
}
