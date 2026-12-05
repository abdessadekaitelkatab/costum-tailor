import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type TextProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C, serif } from '@/lib/theme';
import { useApp } from '@/lib/app';
import { isConfigured } from '@/lib/supabase';

export function T({ style, kind = 'body', ...p }: TextProps & { kind?: 'body' | 'muted' | 'eyebrow' | 'h1' | 'h2' | 'small' }) {
  const { rtl } = useApp();
  return <Text {...p} style={[s.base, s[kind], { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' }, style]} />;
}
export function Screen({ children, scroll = true, style }: { children: React.ReactNode; scroll?: boolean; style?: ViewStyle }) {
  const { t } = useApp();
  const body = !isConfigured ? <Card><T>{t('common.notConfigured')}</T></Card> : children;
  return (
    <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
      {scroll ? <ScrollView contentContainerStyle={[s.pad, style]}>{body}</ScrollView> : <View style={[s.pad, { flex: 1 }, style]}>{body}</View>}
    </SafeAreaView>
  );
}
export function Button({ title, onPress, kind = 'primary', disabled, loading }: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'gold'; disabled?: boolean; loading?: boolean }) {
  const bg = kind === 'primary' ? C.ink : kind === 'gold' ? C.gold : 'transparent';
  const fg = kind === 'primary' ? C.ivory : C.ink;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || loading} style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, kind === 'ghost' && { borderWidth: 1, borderColor: C.ink }]}>
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{title.toUpperCase()}</Text>}
    </Pressable>
  );
}
export const Card = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => <View style={[s.card, style]}>{children}</View>;
export const Badge = ({ label, tone }: { label: string; tone?: 'gold' | 'ok' | 'danger' }) => (
  <View style={[s.badge, tone && { borderColor: C[tone === 'gold' ? 'gold' : tone] }]}><Text style={[s.badgeText, tone && { color: C[tone === 'gold' ? 'goldDark' : tone] }]}>{label.toUpperCase()}</Text></View>
);
export const Loading = () => <View style={{ padding: 40 }}><ActivityIndicator color={C.ink} /></View>;
export const Row = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => { const { rtl } = useApp(); return <View style={[{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }, style]}>{children}</View>; };

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.paper },
  pad: { padding: 20, paddingBottom: 48, gap: 14 },
  base: { color: C.ink, fontSize: 16, lineHeight: 23 },
  body: {}, muted: { color: C.stone, fontSize: 14, lineHeight: 20 }, small: { fontSize: 13, lineHeight: 18 },
  eyebrow: { color: C.goldDark, fontSize: 11, letterSpacing: 2, textTransform: 'uppercase' },
  h1: { fontFamily: serif, fontSize: 36, lineHeight: 40 }, h2: { fontFamily: serif, fontSize: 24, lineHeight: 29 },
  btn: { minHeight: 50, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 12, letterSpacing: 1.8 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, padding: 16, gap: 8 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderColor: C.line, backgroundColor: C.ivory, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 10, letterSpacing: 1, color: C.ink },
});
