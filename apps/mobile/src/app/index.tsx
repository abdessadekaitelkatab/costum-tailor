import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, Linking, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { C } from '@/lib/theme';

const SITE = (process.env.EXPO_PUBLIC_SITE_URL || 'https://costumtailor.online').replace(/\/+$/, '');
const hostOf = (u: string) => (u.match(/^https?:\/\/([^/?#:]+)/i)?.[1] ?? '').toLowerCase();
/** Pages of the platform stay in the app; everything else (WhatsApp, phone, e-mail, maps, other sites) opens outside. */
const INSIDE = new Set([hostOf(SITE), 'linear-indigo-dog-58.hostingersite.com']);
const isInside = (u: string) => /^(about:|data:|blob:)/i.test(u) || INSIDE.has(hostOf(u));
// The package types default the extra-props generic to `undefined`, which collapses props to `never`.
const Web = WebView<object>;

export default function Platform() {
  const web = useRef<WebView<object>>(null);
  const [canBack, setCanBack] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  // Android back button: go back in the platform first
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canBack) { web.current?.goBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [canBack]);

  const onShouldStart = useCallback((req: ShouldStartLoadRequest) => {
    if (isInside(req.url)) return true;
    Linking.openURL(req.url).catch(() => {});
    return false;
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F4EE' }} edges={['top', 'bottom']}>
      {failed ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: C.ink }}>
          <Image source={require('../../assets/images/splash-icon.png')} style={{ width: 160, height: 160, marginBottom: 24 }} resizeMode="contain" />
          <Text style={{ color: C.ivory, fontSize: 17, textAlign: 'center', marginBottom: 6 }}>Pas de connexion internet</Text>
          <Text style={{ color: C.stone, fontSize: 14, textAlign: 'center', marginBottom: 24 }}>Vérifiez le réseau puis réessayez.</Text>
          <Pressable onPress={() => { setFailed(false); setLoading(true); web.current?.reload(); }} style={{ backgroundColor: C.gold, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 999 }}>
            <Text style={{ color: C.ink, fontWeight: '600', letterSpacing: 1 }}>RÉESSAYER</Text>
          </Pressable>
        </View>
      ) : null}
      <Web
        ref={web}
        style={{ flex: 1, backgroundColor: '#F7F4EE', display: failed ? 'none' : 'flex' }}
        source={{ uri: `${SITE}/` }}
        originWhitelist={['https://*', 'about:*', 'data:*', 'blob:*']}
        onShouldStartLoadWithRequest={onShouldStart}
        setSupportMultipleWindows={false}
        onNavigationStateChange={(s: WebViewNavigation) => setCanBack(s.canGoBack)}
        onLoadEnd={() => setLoading(false)}
        onError={() => setFailed(true)}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        allowsBackForwardNavigationGestures
        allowsInlineMediaPlayback
        mediaCapturePermissionGrantType="grant"
        textZoom={100}
        overScrollMode="never"
        applicationNameForUserAgent="CostumTailorApp/2.0"
        cacheEnabled
      />
      {loading && !failed ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: C.ink }}>
          <Image source={require('../../assets/images/splash-icon.png')} style={{ width: 200, height: 200 }} resizeMode="contain" />
          <ActivityIndicator color={C.gold} style={{ marginTop: 24 }} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}
