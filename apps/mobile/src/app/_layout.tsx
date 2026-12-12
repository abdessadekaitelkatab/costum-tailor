import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

/** The app is the COSTUM TAILOR platform itself (staff dashboard, workshop, client account), shown full screen. */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F7F4EE' } }} />
    </SafeAreaProvider>
  );
}
