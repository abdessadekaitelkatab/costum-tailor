import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { makeT, type Locale } from '@ct/shared';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getLocales } from 'expo-localization';
import { supabase } from './supabase';

type Ctx = { locale: Locale; setLocale: (l: Locale) => void; t: ReturnType<typeof makeT>; session: Session | null; ready: boolean; rtl: boolean };
const AppCtx = createContext<Ctx | null>(null);
const deviceLocale = (): Locale => { const c = getLocales()[0]?.languageCode; return c === 'ar' || c === 'en' || c === 'de' ? c : 'fr'; };

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(deviceLocale());
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem('ct_locale').then((v) => { if (v === 'fr' || v === 'ar' || v === 'en') setLocaleState(v); });
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  const value = useMemo<Ctx>(() => ({
    locale, t: makeT(locale), session, ready, rtl: locale === 'ar',
    setLocale: (l) => { setLocaleState(l); AsyncStorage.setItem('ct_locale', l); },
  }), [locale, session, ready]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
export function useApp() { const c = useContext(AppCtx); if (!c) throw new Error('AppProvider missing'); return c; }
