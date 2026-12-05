import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppProvider, useApp } from '@/lib/app';
import { C, serif } from '@/lib/theme';

function Nav() {
  const { t } = useApp();
  return (
    <Stack screenOptions={{ headerTintColor: C.ink, headerStyle: { backgroundColor: C.paper }, headerTitleStyle: { fontFamily: serif }, contentStyle: { backgroundColor: C.paper }, headerBackTitle: t('common.back') }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="product/[slug]" options={{ title: '' }} />
      <Stack.Screen name="order/[number]" options={{ title: '' }} />
      <Stack.Screen name="login" options={{ title: t('nav.signIn'), presentation: 'modal' }} />
    </Stack>
  );
}
export default function RootLayout() {
  return <AppProvider><StatusBar style="dark" /><Nav /></AppProvider>;
}
