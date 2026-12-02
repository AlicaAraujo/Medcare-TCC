import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as ExpoLinking from 'expo-linking';
import { createClient, processLock, SupabaseClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const configured =
  url?.startsWith('https://') &&
  !!key &&
  /^sb_publishable_[A-Za-z0-9_-]+$/.test(key) &&
  !url.includes('SEU-PROJETO');
export const supabase: SupabaseClient | null = configured
  ? createClient(url!, key!, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === 'web',
        ...(Platform.OS !== 'web' ? { lock: processLock } : {}),
      },
    })
  : null;

export function authRedirect() {
  return Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.location.origin
    : ExpoLinking.createURL('auth');
}
