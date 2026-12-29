import type { PmsStoreData } from './types';

export interface PmsApiResult {
  ok: boolean;
  data?: PmsStoreData;
  message?: string;
  error?: string;
}

export async function fetchPmsStore(): Promise<PmsApiResult> {
  try {
    const res = await fetch('/api/pms', { cache: 'no-store' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json.error || `Request failed (${res.status})` };
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, error: 'Network error while loading PMS data' };
  }
}

export async function sendPmsAction(action: string, payload: Record<string, unknown> = {}): Promise<PmsApiResult> {
  try {
    const res = await fetch('/api/pms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, payload }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json.error || `Action failed (${res.status})` };
    return { ok: true, data: json.data, message: json.message };
  } catch {
    return { ok: false, error: 'Network error while saving PMS change' };
  }
}
