import { Colors } from '../constants/colors';
import type { Booking, Contract } from './api';

export type ChipInfo = { label: string; color: string; bg: string };

export function userSigned(c: Contract, userId?: string | null): boolean {
  return userId === c.djId ? !!c.djSignature : !!c.venueSignature;
}

export function needsMySignature(c: Contract, userId?: string | null): boolean {
  if (!userId || (userId !== c.djId && userId !== c.venueId)) return false;
  if (userSigned(c, userId)) return false;
  if (c.status === 'pending_dj' || c.status === 'pending_venue') return true;
  // A draft is the DJ's to send; the client waits for it.
  return c.status === 'draft' && userId === c.djId;
}

export function contractChip(c: Contract, userId?: string | null): ChipInfo {
  if (c.status === 'signed') return { label: 'Signed', color: Colors.success, bg: Colors.successBg };
  if (c.status === 'cancelled') return { label: 'Cancelled', color: Colors.error, bg: Colors.errorBg };
  if (c.status === 'expired') return { label: 'Expired', color: Colors.textMuted, bg: Colors.surfaceHigh };
  if (needsMySignature(c, userId)) return { label: 'Needs your signature', color: Colors.warning, bg: Colors.warningBg };
  if (c.status === 'draft') return { label: 'Draft', color: Colors.textSecondary, bg: Colors.surfaceHigh };
  return { label: 'Waiting on other party', color: Colors.primaryLight, bg: Colors.primaryMuted };
}

export function bookingTotal(b?: Booking | null, c?: Contract | null): number | null {
  if (b) {
    const rate = b.finalRate || b.proposedRate || 0;
    if (rate && b.duration) return rate * b.duration;
  }
  return c?.paymentTerms?.totalAmount ?? null;
}

export function money(n: number | null | undefined): string {
  return n == null ? '' : `$${Math.round(n).toLocaleString('en-US')}`;
}

export function shortDate(d?: string | null): string {
  if (!d) return '';
  try {
    return new Date(d).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}
