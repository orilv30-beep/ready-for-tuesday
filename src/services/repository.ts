import type { DataRepository } from '../types';
import { LocalStorageRepository } from './localStorageRepository';

let activeMode: 'local' | 'supabase' = 'local';

function hasSupabaseEnvConfig(): boolean {
  const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  return url.length > 0 && anonKey.length > 0;
}

export function getActiveStorageMode(): 'local' | 'supabase' {
  return activeMode;
}

export async function resolveRepository(): Promise<DataRepository> {
  if (hasSupabaseEnvConfig()) {
    const {
      SupabaseRepository,
      hasAuthenticatedSupabaseSession,
      isSupabaseConfigured,
    } = await import('./supabaseRepository');
    if (isSupabaseConfigured() && (await hasAuthenticatedSupabaseSession())) {
      activeMode = 'supabase';
      return new SupabaseRepository();
    }
  }
  activeMode = 'local';
  return new LocalStorageRepository();
}
