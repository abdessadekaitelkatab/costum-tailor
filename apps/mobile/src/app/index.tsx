import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, Linking, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { C } from '@/lib/theme';

const SITE = (process.env.EXPO_PUBLIC_SITE_URL || 'https://costumtailor.online').replace(/\/+$/, '');
const hostOf = (u: string) => (u.match(/^https?:\/\/([^/?#:]+)/i)?.[1] ?? '').toLowerCase();
/** Pages of the platform stay in the app; everything else (WhatsApp, phone, e-mail, maps, other sites) opens outside. */
const INSIDE = new Set([hostOf(SITE), 'linear-indigo-dog-58.hostingersite.com']);
const isInside = (u: string) => /^(about:|data:|blob:)/i.test(u) || INSIDE.has(hostOf(u));
/** Tells the platform this app can hand files to Android's share sheet (receipt PDF -> WhatsApp). */
const BRIDGE = 'window.ctNative={share:1};true;';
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

  // "Envoyer le reçu (PDF)": the page sends the file; Android's share sheet sends it (WhatsApp, Gmail…) as a real PDF
  const onMessage = useCallback(async (e: WebViewMessageEvent) => {
    if (!INSIDE.has(hostOf(e.nativeEvent.url))) return;
    let m: { type?: string; name?: string; mime?: string; base64?: string; text?: string };
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.type !== 'ct-share' || !m.base64) return;
    try {
      const file = new File(Paths.cache, (m.name || 'document.pdf').replace(/[^\w.-]/g, '_'));
      if (file.exists) file.delete();
      file.create();
      await file.write(m.base64, { encoding: 'base64' });
      await Sharing.shareAsync(file.uri, { mimeType: m.mime || 'application/pdf', dialogTitle: m.text, UTI: 'com.adobe.pdf' });
    } catch { /* share sheet closed or not available */ }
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
        injectedJavaScriptBeforeContentLoaded={BRIDGE}
        onMessage={onMessage}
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
        applicationNameForUserAgent="CostumTailorApp/2.1"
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
