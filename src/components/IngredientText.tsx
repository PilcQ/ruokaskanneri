import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Highlight, HighlightType } from '@/engine/types';
import { C } from '@/theme/colors';

const HL_STYLE: Record<HighlightType, { bg: string; fg: string; prefix?: string; label: string }> = {
  forbidden: { bg: C.red, fg: '#fff', label: 'Kielletty' },
  unclear: { bg: C.red, fg: '#fff', prefix: '❗', label: 'Epäselvä alkuperä' },
  trace: { bg: C.redSoft, fg: C.text, label: 'Saattaa sisältää' },
  extra: { bg: C.orange, fg: '#fff', label: 'Lisäsuodatin' },
  uncertain: { bg: C.orangeSoft, fg: C.text, prefix: '?', label: 'Epävarma luku' },
  safe: { bg: C.greenSoft, fg: C.green, label: 'Turvallinen poikkeus' },
};

export function splitByHighlights(text: string, highlights: Highlight[]) {
  const parts: { text: string; type?: HighlightType }[] = [];
  let pos = 0;
  for (const h of [...highlights].sort((a, b) => a.start - b.start)) {
    if (h.start < pos) continue;
    if (h.start > pos) parts.push({ text: text.slice(pos, h.start) });
    parts.push({ text: text.slice(h.start, h.end), type: h.type });
    pos = h.end;
  }
  if (pos < text.length) parts.push({ text: text.slice(pos) });
  return parts;
}

export function IngredientText({
  text,
  highlights,
  scale,
  onScale,
  note,
}: {
  text: string;
  highlights: Highlight[];
  scale: number;
  onScale: (s: number) => void;
  note?: string;
}) {
  const fontSize = Math.round(19 * scale);
  const parts = splitByHighlights(text, highlights);
  const usedTypes = [...new Set(highlights.map((h) => h.type))];

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.title}>Ainesosat</Text>
        <View style={styles.sizeButtons}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pienennä tekstiä"
            onPress={() => onScale(scale - 0.15)}
            style={styles.sizeBtn}>
            <Text style={styles.sizeLabel}>A−</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Suurenna tekstiä"
            onPress={() => onScale(scale + 0.15)}
            style={styles.sizeBtn}>
            <Text style={[styles.sizeLabel, { fontSize: 22 }]}>A+</Text>
          </Pressable>
        </View>
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
      <Text style={[styles.body, { fontSize, lineHeight: Math.round(fontSize * 1.5) }]} selectable>
        {parts.map((p, i) => {
          if (!p.type) return <Text key={i}>{p.text}</Text>;
          const s = HL_STYLE[p.type];
          return (
            <Text key={i} style={{ backgroundColor: s.bg, color: s.fg, fontWeight: '800' }}>
              {s.prefix ? `${s.prefix} ` : ''}
              {p.text}
            </Text>
          );
        })}
      </Text>
      {usedTypes.length > 0 ? (
        <View style={styles.legend}>
          {usedTypes.map((t) => (
            <View key={t} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: HL_STYLE[t].bg }]} />
              <Text style={styles.legendLabel}>
                {HL_STYLE[t].prefix ? `${HL_STYLE[t].prefix} ` : ''}
                {HL_STYLE[t].label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: C.surface, borderRadius: 16, padding: 16, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 20, fontWeight: '800', color: C.text },
  sizeButtons: { flexDirection: 'row', gap: 8 },
  sizeBtn: {
    minWidth: 52,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  sizeLabel: { fontSize: 17, fontWeight: '800', color: C.primary },
  note: { fontSize: 15, color: C.textMuted, fontStyle: 'italic' },
  body: { color: C.text },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 16, height: 16, borderRadius: 4 },
  legendLabel: { fontSize: 14, color: C.textMuted },
});
