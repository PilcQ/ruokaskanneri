import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { APP_NAME } from '@/constants/app';
import { refreshGroupCorrections } from '@/services/groups';
import { sendPendingCorrections } from '@/services/ownCorrections';
import { sendPendingPhotos } from '@/services/productPhotos';
import { AppStateProvider } from '@/state/AppState';
import { C } from '@/theme/colors';

export default function RootLayout() {
  // Corrections saved offline are sent for review when the app starts again.
  useEffect(() => {
    sendPendingCorrections().catch(() => {});
    sendPendingPhotos().catch(() => {});
    refreshGroupCorrections().catch(() => {});
  }, []);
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
          <Stack.Screen name="omat" options={{ title: 'Omat tiedot' }} />
          <Stack.Screen name="ryhma" options={{ title: 'Oma ryhmä' }} />
          <Stack.Screen name="liity" options={{ title: 'Liity ryhmään' }} />
          <Stack.Screen name="yllapito" options={{ title: 'Ylläpito' }} />
        </Stack>
      </AppStateProvider>
    </SafeAreaProvider>
  );
}
