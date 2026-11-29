import { api } from '../api';

/** A reading as `GET /api/glucose` serves it (worker/src/glucose.ts `GlucoseReading`). */
export interface GlucoseReading {
  ts: string; // UTC ISO
  mgDl: number;
  trend: number | null; // 1…5, LibreLinkUp's arrow
  source: 'llu' | 'ha' | 'csv';
  kind: 'historic' | 'current' | 'scan';
}

/** Readings with `from <= ts < to` (at most 31 days), sorted by ts; every source and kind. */
export async function getGlucose(from: string, to: string): Promise<GlucoseReading[]> {
  const query = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  return (await api<{ readings: GlucoseReading[] }>(`/glucose?${query}`)).readings;
}
