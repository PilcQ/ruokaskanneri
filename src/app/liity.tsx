import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { JoinForm } from '@/components/JoinForm';
import { styles as ui } from '@/components/ui';
import { formatInviteCode, parseInviteInput } from '@/services/groups';
import { C } from '@/theme/colors';

/** Opened from an invite link: .../liity?koodi=0A1B2C3D4E */
export default function JoinScreen() {
  const { koodi } = useLocalSearchParams<{ koodi?: string }>();
  const code = parseInviteInput(koodi ?? '');
  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Liity ryhmään' }} />
      <Text style={styles.title}>Sinut on kutsuttu ryhmään</Text>
      <Text style={styles.text}>
        Ryhmän jäsenet näkevät toistensa tuotekorjaukset heti. Allergiaprofiilisi pysyy omassa puhelimessasi.
      </Text>
      {code ? <Text style={ui.muted}>Kutsukoodi {formatInviteCode(code)}</Text> : null}
      <JoinForm initialCode={code ?? ''} onJoined={() => router.replace('/ryhma')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14 },
  title: { fontSize: 24, fontWeight: '900', color: C.text },
  text: { fontSize: 17, color: C.text },
});
