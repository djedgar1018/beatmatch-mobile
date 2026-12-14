import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';

export interface MixPeaks { duration: number; peaks: number[] }

/**
 * Precomputed loudness peaks (~200 values, 0..1) for a mix. expo-video/expo-audio expose no PCM,
 * so every visual is driven from these. `full` = whole file (owner listening to their own mix);
 * otherwise only the first 50s (the public preview). Fails quietly: callers fall back to a plain bar.
 */
export function useMixPeaks(mixId: string | undefined, opts: { full: boolean; enabled?: boolean }) {
  const span = opts.full ? 'full' : 'preview';
  const q = useQuery<MixPeaks | null>({
    queryKey: ['mix-peaks', mixId, span],
    enabled: !!mixId && opts.enabled !== false,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      try {
        const r = await apiFetch<MixPeaks>(
          `/api/mixes/${mixId}/peaks${opts.full ? '' : '?span=preview'}`,
          { authRequired: false },
        );
        return Array.isArray(r?.peaks) && r.peaks.length > 1 ? r : null;
      } catch (_) {
        return null;
      }
    },
  });
  return q.data ?? null;
}

/** Peak (0..1) under the playhead. `duration` is the player's duration; falls back to the peaks' own. */
export function peakAt(data: MixPeaks | null, position: number, duration: number): number {
  if (!data || !data.peaks.length) return 0;
  const total = data.duration > 0 ? data.duration : duration;
  if (!(total > 0)) return 0;
  const i = Math.min(data.peaks.length - 1, Math.max(0, Math.floor((position / total) * data.peaks.length)));
  return data.peaks[i] ?? 0;
}
