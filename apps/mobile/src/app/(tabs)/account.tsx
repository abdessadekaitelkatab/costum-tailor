import * as WebBrowser from 'expo-web-browser';
import { Pressable } from 'react-native';
import { LOCALES, type Locale } from '@ct/shared';
import { Button, Card, Row, Screen, T } from '@/components/ui';
import { NeedAuth } from '@/components/need-auth';
import { useApp } from '@/lib/app';
import { useLoad } from '@/lib/hooks';
import { SITE_URL, supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';

const LABEL: Record<Locale, string> = { fr: 'Français', ar: 'العربية', en: 'English', de: 'Deutsch' };

export default function Account() {
  const { t, locale, setLocale, session } = useApp();
  const { data } = useLoad(async () => {
    if (!session) return null;
    const [{ data: p }, { count }] = await Promise.all([
      supabase.from('profiles').select('full_name,email').eq('id', session.user.id).single(),
      supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', session.user.id).is('read_at', null),
    ]);
    return { p, unread: count ?? 0 };
  }, [session?.user.id]);
  const changeLocale = async (l: Locale) => { setLocale(l); if (session) await supabase.from('profiles').update({ locale: l }).eq('id', session.user.id); };
  return (
    <>
      {!session ? <NeedAuth /> : (
        <Screen>
          <T kind="eyebrow">{t('account.title')}</T>
          <T kind="h1">{data?.p?.full_name ?? data?.p?.email ?? ''}</T>
          {data && data.unread > 0 && <Card><T>{t('account.notifications')}: {data.unread}</T>{SITE_URL ? <Button kind="ghost" title={t('common.view')} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/${locale}/account/notifications`)} /> : null}</Card>}
          <Card>
            <T kind="eyebrow">{t('common.language')}</T>
            <Row>{LOCALES.map((l) => (
              <Pressable key={l} onPress={() => changeLocale(l)} accessibilityRole="button" accessibilityState={{ selected: l === locale }} style={{ paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: l === locale ? C.ink : C.line }}>
                <T>{LABEL[l]}</T>
              </Pressable>
            ))}</Row>
          </Card>
          {SITE_URL ? <Button kind="ghost" title={t('account.settings')} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/${locale}/account/settings`)} /> : null}
          {SITE_URL ? <Button kind="ghost" title={t('footer.privacy')} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/${locale}/privacy`)} /> : null}
          <Button title={t('nav.signOut')} onPress={() => supabase.auth.signOut()} />
        </Screen>
      )}
    </>
  );
}
