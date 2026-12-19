import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { HistoryRow } from '@/components/HistoryRow';
import { Icon } from '@/components/Icon';
import { BigButton, styles as ui } from '@/components/ui';
import { Welcome } from '@/components/Welcome';
import { ALLERGEN_LABELS_FI } from '@/engine/terms';
import { parseScannedCode } from '@/scanner/parseBarcode';
import type { UserProfile } from '@/engine/types';
import { useAppState } from '@/state/AppState';
import { C } from '@/theme/colors';

function profileSummary(p: UserProfile): string {
  const allergens = p.allergens.map((a) => ALLERGEN_LABELS_FI[a]).join(', ') || 'ei pääallergioita';
  const mode = p.wheatStrictness === 'STRICT_WHEAT_ALLERGY' ? 'tiukka vehnäallergia' : 'keliakia';
  return `${allergens} · ${mode}`;
}

export default function Home() {
  const { activeProfiles, state, ready, acceptDisclaimer, updateProfile } = useAppState();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  // Typing the barcode is a fallback when the camera can't read it (glare, browsers without a scanner).
  const openCode = () => {
    const parsed = parseScannedCode('manual', code.replace(/\s+/g, ''));
    if (parsed.kind === 'gtin') {
      setCodeError(null);
      setCode('');
      router.push({ pathname: '/product/[code]', params: { code: parsed.gtin } });
    } else {
      setCodeError(
        parsed.reason === 'invalid-check-digit'
          ? 'Tarkista numerot – viivakoodin tarkistusnumero ei täsmää.'
          : 'Syötä viivakoodin numerot (8, 12 tai 13 numeroa).',
      );
    }
  };

  // Wait for saved state so the welcome screen doesn't flash for returning users.
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (!state.disclaimerAcceptedAt) {
    const me = activeProfiles[0];
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <Welcome profile={me} onChangeProfile={updateProfile} onAccept={acceptDisclaimer} />
      </>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Stack.Screen options={{ headerShown: true }} />
      <View style={styles.profileBox}>
        <View style={styles.profileHeader}>
          <Text style={styles.profileTitle}>Tarkistetaan profiilille</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Asetukset"
            accessibilityHint="Muuta allergioita ja tarkistuksen tiukkuutta"
            hitSlop={8}
            onPress={() => router.push('/settings')}
            style={({ pressed }) => [styles.settingsBtn, pressed && { opacity: 0.6 }]}>
            <Icon name="cog-outline" size={26} color={C.primary} />
          </Pressable>
        </View>
        {activeProfiles.map((p) => (
          <Text key={p.id} style={styles.profileLine}>
            <Text style={{ fontWeight: '800' }}>{p.name}:</Text> {profileSummary(p)}
          </Text>
        ))}
      </View>

      <BigButton icon="barcode-scan" label="Skannaa viivakoodi" onPress={() => router.push('/scan')} />
      <View style={styles.codeBox}>
        <Text style={ui.sectionTitle}>Tai kirjoita viivakoodin numerot</Text>
        <View style={styles.codeRow}>
          <TextInput
            value={code}
            onChangeText={(v) => {
              setCode(v);
              setCodeError(null);
            }}
            onSubmitEditing={openCode}
            placeholder="esim. 6412345678907"
            placeholderTextColor={C.textMuted}
            keyboardType="number-pad"
            inputMode="numeric"
            returnKeyType="search"
            style={styles.codeInput}
            accessibilityLabel="Viivakoodin numerot"
          />
          <Pressable
            accessibilityRole="button"
            onPress={openCode}
            disabled={code.trim().length === 0}
            style={({ pressed }) => [
              styles.codeBtn,
              code.trim().length === 0 && { opacity: 0.45 },
              pressed && { opacity: 0.75 },
            ]}>
            <Text style={styles.codeBtnLabel}>Hae</Text>
          </Pressable>
        </View>
        {codeError ? (
          <Text style={styles.codeError} accessibilityLiveRegion="polite" accessibilityRole="alert">
            {codeError}
          </Text>
        ) : null}
      </View>

      <View style={styles.history}>
        <View style={styles.historyHeader}>
          <Text style={ui.sectionTitle}>Viimeksi tarkistetut</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Omat tiedot: kaikki skannatut ja omat muutokset"
            hitSlop={8}
            onPress={() => router.push('/omat')}
            style={({ pressed }) => [styles.allLink, pressed && { opacity: 0.6 }]}>
            <Text style={styles.allLinkText}>Omat tiedot</Text>
            <Icon name="chevron-right" size={22} color={C.primary} />
          </Pressable>
        </View>
        {state.history.length === 0 ? <Text style={ui.muted}>Ei vielä skannauksia.</Text> : null}
        {state.history.slice(0, 10).map((h) => (
          <HistoryRow key={h.id} item={h} />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 14, paddingBottom: 40 },
  profileBox: { backgroundColor: C.surface, borderRadius: 16, padding: 16, gap: 4 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  settingsBtn: {
    width: 44,
    height: 44,
    marginVertical: -10,
    marginRight: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileTitle: { fontSize: 14, fontWeight: '800', color: C.textMuted, letterSpacing: 0.4 },
  profileLine: { fontSize: 17, color: C.text },
  codeBox: { gap: 8 },
  codeRow: { flexDirection: 'row', gap: 8 },
  codeInput: {
    flex: 1,
    minWidth: 0,
    width: '100%',
    minHeight: 52,
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 20,
    color: C.text,
    backgroundColor: '#fff',
    letterSpacing: 1,
  },
  codeBtn: {
    minWidth: 72,
    borderRadius: 12,
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeBtnLabel: { color: '#fff', fontSize: 18, fontWeight: '800' },
  codeError: { color: C.red, fontSize: 15, fontWeight: '700' },
  history: { marginTop: 10, gap: 8 },
  historyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  allLink: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  allLinkText: { fontSize: 16, fontWeight: '800', color: C.primary },
});
