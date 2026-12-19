import { StyleSheet, Text, View } from 'react-native';

import type { OriginResult } from '@/engine/originClassifier';
import { C } from '@/theme/colors';

import { Icon } from './Icon';

const BG = { GREEN: C.green, ORANGE: C.orange, RED: C.red, GREY: C.greySoft } as const;

export function OriginCard({ origin }: { origin: OriginResult }) {
  const grey = origin.light === 'GREY';
  const fg = grey ? C.text : '#fff';
  const isFinland = origin.zone === 'FINLAND';
  return (
    <View style={[styles.card, { backgroundColor: BG[origin.light] }]} accessibilityLabel={origin.title}>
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
  card: { borderRadius: 16, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  flag: { fontSize: 44 },
  flagBig: { fontSize: 60 },
  texts: { flex: 1, gap: 2 },
  kicker: { fontSize: 13, fontWeight: '800', letterSpacing: 0.6 },
  title: { fontSize: 19, fontWeight: '800' },
  detail: { fontSize: 14 },
});
