import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';

export interface MixVisuals { artist: string | null; videoIds: string[] }

/** Concert-footage config for a mix (artist + YouTube ids). Public; null on any error so callers keep the plain waveform. */
export function useMixVisuals(mixId: string | undefined) {
  const q = useQuery<MixVisuals | null>({
    queryKey: ['mix-visuals', mixId],
    enabled: !!mixId,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      try {
        const r = await apiFetch<MixVisuals>(`/api/mixes/${mixId}/visuals`, { authRequired: false });
        return r && Array.isArray(r.videoIds) ? { artist: r.artist ?? null, videoIds: r.videoIds } : null;
      } catch (_) {
        return null;
      }
    },
  });
  return q.data ?? null;
}

/** Owner only. Links are YouTube URLs or bare ids; the server validates and returns the saved shape. */
export function saveMixVisuals(mixId: string, body: { artist: string; links: string[] }): Promise<MixVisuals> {
  return apiFetch<MixVisuals>(`/api/mixes/${mixId}/visuals`, { method: 'PUT', body: JSON.stringify(body) });
}
