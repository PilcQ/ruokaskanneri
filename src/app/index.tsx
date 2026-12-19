import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BigButton, styles as ui } from '@/components/ui';
import { ALLERGEN_LABELS_FI } from '@/engine/terms';
import type { UserProfile } from '@/engine/types';
import { useAppState } from '@/state/AppState';
import { C, LIGHT_COLORS } from '@/theme/colors';

function profileSummary(p: UserProfile): string {
  const allergens = p.allergens.map((a) => ALLERGEN_LABELS_FI[a]).join(', ') || 'ei pääallergioita';
  const mode = p.wheatStrictness === 'STRICT_WHEAT_ALLERGY' ? 'tiukka vehnäallergia' : 'keliakia';
  return `${allergens} · ${mode}`;
}

export default function Home() {
  const { activeProfiles, state } = useAppState();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.profileBox}>
        <Text style={styles.profileTitle}>Tarkistetaan profiilille</Text>
        {activeProfiles.map((p) => (
          <Text key={p.id} style={styles.profileLine}>
            <Text style={{ fontWeight: '800' }}>{p.name}:</Text> {profileSummary(p)}
          </Text>
        ))}
      </View>

      <BigButton icon="📷" label="Skannaa viivakoodi" onPress={() => router.push('/scan')} />
      <BigButton
        icon="⌨️"
        label="Syötä ainesosat käsin"
        variant="secondary"
        onPress={() => router.push('/manual')}
      />
      <BigButton icon="⚙️" label="Asetukset" variant="secondary" onPress={() => router.push('/settings')} />

      <View style={styles.history}>
        <Text style={ui.sectionTitle}>Viimeksi tarkistetut</Text>
        {state.history.length === 0 ? <Text style={ui.muted}>Ei vielä skannauksia.</Text> : null}
        {state.history.slice(0, 15).map((h) => (
          <Pressable
            key={h.id}
            disabled={!h.gtin}
            onPress={() => h.gtin && router.push({ pathname: '/product/[code]', params: { code: h.gtin } })}
            style={({ pressed }) => [styles.historyRow, pressed && { opacity: 0.7 }]}>
            <View style={[styles.dot, { backgroundColor: LIGHT_COLORS[h.light] }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.historyName} numberOfLines={1}>
                {h.name}
              </Text>
              <Text style={styles.historyHeadline} numberOfLines={1}>
                {h.headline}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 14, paddingBottom: 40 },
  profileBox: { backgroundColor: C.surface, borderRadius: 16, padding: 16, gap: 4 },
  profileTitle: { fontSize: 14, fontWeight: '800', color: C.textMuted, letterSpacing: 0.4 },
  profileLine: { fontSize: 17, color: C.text },
  history: { marginTop: 10, gap: 8 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  dot: { width: 18, height: 18, borderRadius: 9 },
  historyName: { fontSize: 17, fontWeight: '700', color: C.text },
  historyHeadline: { fontSize: 14, color: C.textMuted },
});
