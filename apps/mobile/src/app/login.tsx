import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput } from 'react-native';
import { errorKey, type TKey } from '@ct/shared';
import { Button, Row, Screen, T } from '@/components/ui';
import { useApp } from '@/lib/app';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';

export default function Login() {
  const { t, locale, rtl } = useApp();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [name, setName] = useState(''); const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const fail = (m?: string) => { const k = errorKey(m); setMsg({ error: t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }) }); };
  async function submit() {
    setBusy(true); setMsg({});
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      setBusy(false); if (error) return setMsg({ error: error.message }); router.back(); return;
    }
    if (!consent || password.length < 8 || !name.trim()) { setBusy(false); return fail(); }
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim(), locale, privacy_consent: true, marketing_consent: false } } });
    setBusy(false);
    if (error) return setMsg({ error: error.message });
    if (data.session) router.back(); else setMsg({ ok: t('mobile.checkEmail') });
  }
  const input = [s.input, { textAlign: rtl ? 'right' : 'left' } as const];
  return (
    <Screen>
      <T kind="h1">{mode === 'in' ? t('nav.signIn') : t('mobile.createAccount')}</T>
      {mode === 'up' && <TextInput style={input} placeholder={t('common.name')} value={name} onChangeText={setName} autoComplete="name" accessibilityLabel={t('common.name')} />}
      <TextInput style={input} placeholder={t('common.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" accessibilityLabel={t('common.email')} />
      <TextInput style={input} placeholder="••••••••" value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'in' ? 'current-password' : 'new-password'} accessibilityLabel="Password" />
      {mode === 'up' && <Row><Switch value={consent} onValueChange={setConsent} trackColor={{ true: C.gold }} accessibilityLabel={t('mobile.consent')} /><T kind="small" style={{ flex: 1 }}>{t('mobile.consent')}</T></Row>}
      {msg.error && <T style={{ color: C.danger }} accessibilityRole="alert">{msg.error}</T>}
      {msg.ok && <T style={{ color: C.ok }}>{msg.ok}</T>}
      <Button title={mode === 'in' ? t('nav.signIn') : t('mobile.createAccount')} onPress={submit} loading={busy} disabled={!email || !password || (mode === 'up' && (!consent || !name))} />
      <Pressable onPress={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg({}); }} accessibilityRole="button">
        <T kind="muted" style={{ textDecorationLine: 'underline' }}>{mode === 'in' ? `${t('mobile.noAccount')} ${t('mobile.createAccount')}` : `${t('mobile.haveAccount')} ${t('nav.signIn')}`}</T>
      </Pressable>
    </Screen>
  );
}
const s = StyleSheet.create({ input: { minHeight: 50, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, fontSize: 16, color: C.ink } });
