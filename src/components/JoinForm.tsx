import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { GROUP_ERROR_TEXT, joinGroup, parseInviteInput, refreshGroupCorrections } from '@/services/groups';
import { C } from '@/theme/colors';

import { BigButton } from './ui';

export function JoinForm({ initialCode = '', onJoined }: { initialCode?: string; onJoined: () => void }) {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = parseInviteInput(code);

  const join = async () => {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    const r = await joinGroup(parsed, name.trim() || null);
    setBusy(false);
    if (!r.ok) return setError(GROUP_ERROR_TEXT[r.error]);
    await refreshGroupCorrections().catch(() => null);
    onJoined();
  };

  return (
    <View style={{ gap: 10 }}>
      <TextInput
        value={code}
        onChangeText={setCode}
        placeholder="Kutsukoodi, esim. 0A1B2-C3D4E"
        placeholderTextColor={C.textMuted}
        autoCapitalize="characters"
        autoCorrect={false}
        style={styles.input}
        accessibilityLabel="Kutsukoodi"
      />
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Nimesi ryhmässä, esim. Isä (valinnainen)"
        placeholderTextColor={C.textMuted}
        maxLength={40}
        style={styles.input}
        accessibilityLabel="Nimesi ryhmässä"
      />
      <BigButton
        icon="account-multiple-plus-outline"
        label={busy ? 'Liitytään…' : 'Liity ryhmään'}
        onPress={join}
        disabled={!parsed || busy}
      />
      {error ? (
        <Text style={styles.err} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 52,
    fontSize: 18,
    color: C.text,
    backgroundColor: '#fff',
  },
  err: { fontSize: 16, fontWeight: '700', color: C.red },
});
