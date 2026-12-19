import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { evaluateForProfiles } from '@/engine/allergenEngine';
import type { OriginResult } from '@/engine/originClassifier';
import type { EngineInput, Finding } from '@/engine/types';
import { useAppState } from '@/state/AppState';
import { C, LIGHT_COLORS } from '@/theme/colors';

import { AlternativeProductsSlot } from './AlternativeProductsSlot';
import { IngredientText } from './IngredientText';
import { OriginCard } from './OriginCard';
import { TrafficLightCard } from './TrafficLightCard';

const FINDING_ICON: Partial<Record<Finding['kind'], string>> = {
  CONTAINS: '⛔',
  UNCLEAR_ORIGIN: '❗',
  TRACE: '⚠️',
  EXTRA: '🟠',
  UNCERTAIN_TEXT: '🔍',
  SAFE_EXCEPTION: '✅',
  INFO: 'ℹ️',
};

export function ResultView({
  input,
  origin,
  gtin,
  notes = [],
}: {
  input: EngineInput;
  origin: OriginResult;
  gtin?: string | null;
  notes?: string[];
}) {
  const { activeProfiles, state, setTextScale } = useAppState();
  const results = useMemo(() => evaluateForProfiles(input, activeProfiles), [input, activeProfiles]);
  const [showWhy, setShowWhy] = useState(false);
  const primary = results[0];
  const multi = results.length > 1;

  return (
    <View style={styles.wrap}>
      <TrafficLightCard result={primary.result} profileName={multi ? primary.profile.name : undefined} />

      {multi
        ? results.slice(1).map(({ profile, result }) => (
            <View key={profile.id} style={[styles.miniRow, { borderLeftColor: LIGHT_COLORS[result.light] }]}>
              <Text style={styles.miniName}>{profile.name}</Text>
              <Text style={styles.miniHeadline}>{result.headline}</Text>
            </View>
          ))
        : null}

      {notes.map((n) => (
        <Text key={n} style={styles.note}>
          ℹ️ {n}
        </Text>
      ))}

      {primary.result.findings.length > 0 ? (
        <View style={styles.why}>
          <Pressable accessibilityRole="button" onPress={() => setShowWhy((v) => !v)} style={styles.whyToggle}>
            <Text style={styles.whyTitle}>{showWhy ? '▾' : '▸'} Miksi tämä tulos?</Text>
          </Pressable>
          {showWhy
            ? primary.result.findings.map((f, i) => (
                <Text key={`${f.kind}-${f.start}-${i}`} style={styles.finding}>
                  {FINDING_ICON[f.kind] ?? '•'} <Text style={styles.findingLabel}>{f.label}</Text> – {f.explanation}
                </Text>
              ))
            : null}
        </View>
      ) : null}

      <OriginCard origin={origin} />

      {input.text ? (
        <IngredientText
          text={input.text}
          highlights={primary.result.highlights}
          scale={state.textScale}
          onScale={setTextScale}
        />
      ) : null}

      {primary.result.light === 'RED' ? <AlternativeProductsSlot result={primary.result} gtin={gtin} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  miniRow: { borderLeftWidth: 8, backgroundColor: C.surface, borderRadius: 10, padding: 12, gap: 2 },
  miniName: { fontSize: 14, fontWeight: '800', color: C.textMuted },
  miniHeadline: { fontSize: 17, fontWeight: '800', color: C.text },
  note: { fontSize: 15, color: C.text, backgroundColor: C.surface, padding: 12, borderRadius: 10 },
  why: { backgroundColor: C.surface, borderRadius: 12, padding: 12, gap: 8 },
  whyToggle: { minHeight: 36, justifyContent: 'center' },
  whyTitle: { fontSize: 17, fontWeight: '800', color: C.primary },
  finding: { fontSize: 16, color: C.text, lineHeight: 22 },
  findingLabel: { fontWeight: '800' },
});
