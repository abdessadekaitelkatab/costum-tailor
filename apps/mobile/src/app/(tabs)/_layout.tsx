import { Tabs } from 'expo-router/js-tabs';
import { Text, type ColorValue } from 'react-native';
import { useApp } from '@/lib/app';
import { C } from '@/lib/theme';

const Icon = ({ glyph, color }: { glyph: string; color: ColorValue }) => <Text style={{ color, fontSize: 18 }}>{glyph}</Text>;
export default function TabsLayout() {
  const { t } = useApp();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.ink, tabBarInactiveTintColor: C.stone, tabBarStyle: { backgroundColor: C.paper, borderTopColor: C.line } }}>
      <Tabs.Screen name="index" options={{ title: t('mobile.collections'), tabBarIcon: ({ color }) => <Icon glyph="◇" color={color} /> }} />
      <Tabs.Screen name="orders" options={{ title: t('account.orders'), tabBarIcon: ({ color }) => <Icon glyph="▤" color={color} /> }} />
      <Tabs.Screen name="measurements" options={{ title: t('account.measurements'), tabBarIcon: ({ color }) => <Icon glyph="⟷" color={color} /> }} />
      <Tabs.Screen name="account" options={{ title: t('nav.account'), tabBarIcon: ({ color }) => <Icon glyph="○" color={color} /> }} />
    </Tabs>
  );
}
