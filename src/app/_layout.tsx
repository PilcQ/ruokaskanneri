import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { APP_NAME } from '@/constants/app';
import { AppStateProvider } from '@/state/AppState';
import { C } from '@/theme/colors';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerTintColor: C.primary,
            headerTitleStyle: { fontWeight: '800', color: C.text },
            contentStyle: { backgroundColor: C.bg },
            headerBackTitle: 'Takaisin',
          }}>
          <Stack.Screen name="index" options={{ title: APP_NAME }} />
          <Stack.Screen name="scan" options={{ title: 'Skannaa', headerShown: false }} />
          <Stack.Screen name="product/[code]" options={{ title: 'Tulos' }} />
          <Stack.Screen name="manual" options={{ title: 'Syötä ainesosat' }} />
          <Stack.Screen name="settings" options={{ title: 'Asetukset' }} />
        </Stack>
      </AppStateProvider>
    </SafeAreaProvider>
  );
}
