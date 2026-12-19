import { StyleSheet, Text, View } from 'react-native';

import type { OriginResult } from '@/engine/originClassifier';
import { C } from '@/theme/colors';

import { Icon } from './Icon';

// Soft tints with dark text and a coloured edge: origin is extra information and must never
// look like the allergen verdict above it.
const BG = { GREEN: C.greenSoft, ORANGE: C.orangeSoft, RED: C.redSoft, GREY: C.greySoft } as const;
const EDGE = { GREEN: C.green, ORANGE: C.orange, RED: C.red, GREY: C.grey } as const;

export function OriginCard({ origin }: { origin: OriginResult }) {
  const grey = origin.light === 'GREY';
  const fg = C.text;
  const isFinland = origin.zone === 'FINLAND';
  return (
    <View
      style={[styles.card, { backgroundColor: BG[origin.light], borderLeftColor: EDGE[origin.light] }]}
      accessibilityLabel={`Alkuperämaa. ${origin.title}`}>
      {origin.flag ? (
        <Text style={[styles.flag, isFinland && styles.flagBig]}>{origin.flag}</Text>
      ) : (
        <Icon name={grey ? 'map-marker-question-outline' : 'earth'} size={44} color={fg} />
      )}
      <View style={styles.texts}>
        <Text style={[styles.kicker, { color: fg }]}>ALKUPERÄMAA</Text>
        <Text style={[styles.title, { color: fg }]}>{origin.title}</Text>
        {origin.detail ? <Text style={[styles.detail, { color: fg }]}>{origin.detail}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderLeftWidth: 8, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  flag: { fontSize: 44 },
  flagBig: { fontSize: 60 },
  texts: { flex: 1, gap: 2 },
  kicker: { fontSize: 13, fontWeight: '800', letterSpacing: 0.6, opacity: 0.75 },
  title: { fontSize: 19, fontWeight: '800' },
  detail: { fontSize: 14 },
});
