import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { OriginResult } from '@/engine/originClassifier';
import { C } from '@/theme/colors';

import { Icon } from './Icon';
import { ScopeBadge, type DataScope } from './ScopeBadge';

// Soft tints with dark text and a coloured edge: origin is extra information and must never
// look like the allergen verdict above it.
const BG = { GREEN: C.greenSoft, ORANGE: C.orangeSoft, RED: C.redSoft, GREY: C.greySoft } as const;
const EDGE = { GREEN: C.green, ORANGE: C.orange, RED: C.red, GREY: C.grey } as const;

export function OriginCard({
  origin,
  onEdit,
  scope,
}: {
  origin: OriginResult;
  onEdit?: () => void;
  /** Not yet approved user data: shows the "Vain sinulle / Vain ryhmässä" badge. */
  scope?: DataScope;
}) {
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
        <View style={styles.kickerRow}>
          <Text style={[styles.kicker, { color: fg }]}>ALKUPERÄMAA</Text>
          {onEdit ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Korjaa alkuperämaa"
              hitSlop={10}
              onPress={onEdit}
              style={({ pressed }) => [styles.editBtn, pressed && { opacity: 0.6 }]}>
              <Icon name="pencil-outline" size={18} color={C.primary} />
              <Text style={styles.editLabel}>Korjaa</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={[styles.title, { color: fg }]}>{origin.title}</Text>
        {origin.detail ? <Text style={[styles.detail, { color: fg }]}>{origin.detail}</Text> : null}
        {scope ? (
          <View style={{ marginTop: 6 }}>
            <ScopeBadge scope={scope} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderLeftWidth: 8, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  flag: { fontSize: 44 },
  flagBig: { fontSize: 60 },
  texts: { flex: 1, gap: 2 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  editBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  editLabel: { fontSize: 15, fontWeight: '800', color: C.primary },
  kicker: { fontSize: 13, fontWeight: '800', letterSpacing: 0.6, opacity: 0.75 },
  title: { fontSize: 19, fontWeight: '800' },
  detail: { fontSize: 14 },
});
