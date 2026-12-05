import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
export const isConfigured = Boolean(SUPABASE_URL && KEY);

/** Same backend and RLS as the website: the publishable key only, never a secret key. */
export const supabase = createClient(SUPABASE_URL || 'https://not-configured.invalid', KEY || 'missing', {
  auth: { storage: Platform.OS === 'web' ? undefined : AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (s) => (s === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh()));
}
export const storageUrl = (path: string) => `${SUPABASE_URL}/storage/v1/object/public/catalog/${path}`;
