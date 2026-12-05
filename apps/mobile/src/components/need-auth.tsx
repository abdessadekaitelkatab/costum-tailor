import { router } from 'expo-router';
import { Button, Screen, T } from './ui';
import { useApp } from '@/lib/app';

export function NeedAuth() {
  const { t } = useApp();
  return <Screen><T kind="h2">{t('account.title')}</T><T kind="muted">{t('mobile.signInLead')}</T><Button title={t('nav.signIn')} onPress={() => router.push('/login')} /></Screen>;
}
