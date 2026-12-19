import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { HistoryItem } from '@/state/AppState';
import { C, LIGHT_COLORS } from '@/theme/colors';
import { formatRelativeFi } from '@/utils/time';

/** The engine's headlines are in capitals for the big result card; lists read better in sentence case. */
export function sentenceCase(s: string): string {
  return s.replace(/^[^:]+/, (head) =>
    head === head.toUpperCase() ? head.charAt(0) + head.slice(1).toLowerCase() : head,
  );
}

export function HistoryRow({ item: h }: { item: HistoryItem }) {
  return (
    <Pressable
      disabled={!h.gtin}
      accessibilityRole="button"
      accessibilityLabel={`${h.name}. ${sentenceCase(h.headline)}. ${formatRelativeFi(h.at)}`}
      onPress={() => h.gtin && router.push({ pathname: '/product/[code]', params: { code: h.gtin } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <View style={[styles.dot, { backgroundColor: LIGHT_COLORS[h.light] }]} />
      {h.imageUrl ? (
        <Image source={{ uri: h.imageUrl }} style={styles.thumb} contentFit="contain" accessible={false} />
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>
          {h.name}
          {h.flag ? <Text accessibilityLabel="alkuperämaa">{`  ${h.flag}`}</Text> : null}
        </Text>
        <Text style={styles.headline} numberOfLines={1}>
          {sentenceCase(h.headline)}
        </Text>
      </View>
      <Text style={styles.time}>{formatRelativeFi(h.at)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  dot: { width: 18, height: 18, borderRadius: 9 },
  thumb: { width: 44, height: 44, borderRadius: 8, backgroundColor: '#fff' },
  name: { fontSize: 17, fontWeight: '700', color: C.text },
  headline: { fontSize: 14, color: C.textMuted },
  time: { fontSize: 13, color: C.textMuted },
});
